#!/usr/bin/env python3
"""One-time, read-only H2 snapshot import into an empty PostgreSQL database.

Requires the exact Traccar H2 JAR and an application-initialized PostgreSQL
schema. This script never changes the H2 source or live Traccar configuration.
"""

import argparse
import csv
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time


IDENTIFIER = re.compile(r"^[A-Za-z][A-Za-z0-9_]*$")
FLOOR_BYTES = 30 * 1024**3
START_BYTES = 75 * 1024**3


def identifier(value):
    if not IDENTIFIER.fullmatch(value):
        raise RuntimeError(f"Unexpected SQL identifier: {value!r}")
    return value


def sql_string(value):
    return "'" + str(value).replace("'", "''") + "'"


def read_csv(path):
    with path.open(newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def disk_guard(workdir, minimum=FLOOR_BYTES):
    free = shutil.disk_usage(workdir).free
    if free < minimum:
        raise RuntimeError(f"Disk safety floor reached: {free:,} bytes free")
    return free


def run_monitored(command, log_path, workdir, env=None):
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT, env=env)
        while process.poll() is None:
            time.sleep(2)
            if shutil.disk_usage(workdir).free < FLOOR_BYTES:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
                raise RuntimeError(f"Disk safety floor reached; stopped {command[0]}")
        if process.returncode:
            raise RuntimeError(f"Command failed with {process.returncode}: {log_path}")


class H2:
    def __init__(self, jar, source, workdir):
        self.jar = jar
        self.source = source
        self.workdir = workdir
        self.size = source.stat().st_size
        self.mtime_ns = source.stat().st_mtime_ns
        self.base = str(source)[:-len(".mv.db")]

    def unchanged(self):
        stat = self.source.stat()
        if stat.st_size != self.size or stat.st_mtime_ns != self.mtime_ns:
            raise RuntimeError("H2 snapshot changed during the import")

    def export_query(self, query, output, label):
        self.unchanged()
        output.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if output.exists():
            output.unlink()
        statement = (
            f"CALL CSVWRITE({sql_string(output)}, {sql_string(query)}, "
            "'charset=UTF-8');"
        )
        command = [
            "java", "-Xmx1g", "-cp", str(self.jar), "org.h2.tools.Shell",
            "-url", f"jdbc:h2:file:{self.base};IFEXISTS=TRUE;ACCESS_MODE_DATA=r;LAZY_QUERY_EXECUTION=1",
            "-user", "sa", "-password", "", "-sql", statement,
        ]
        log_path = self.workdir / f"h2-{label}.log"
        run_monitored(command, log_path, self.workdir)
        if not output.is_file() or "Error:" in log_path.read_text(errors="replace"):
            raise RuntimeError(f"H2 export failed: {log_path}")
        self.unchanged()


class Pg:
    def __init__(self, credentials, workdir):
        values = dict(line.split("=", 1) for line in credentials.read_text().splitlines())
        self.database = identifier(values["database"])
        self.user = identifier(values["user"])
        self.env = dict(os.environ, PGPASSWORD=values["password"])
        self.base = [
            "psql", "-X", "-w", "-h", "127.0.0.1", "-p", "5432",
            "-U", self.user, "-d", self.database, "-v", "ON_ERROR_STOP=1",
        ]
        self.workdir = workdir

    def query(self, statement):
        result = subprocess.run(
            self.base + ["-At", "-F", "\t", "-c", statement],
            env=self.env, capture_output=True, text=True,
        )
        if result.returncode:
            raise RuntimeError(f"PostgreSQL query failed: {result.stderr.strip()}")
        # psql prints an empty line for a single SQL NULL. Keep it distinct
        # from a query returning no rows (empty stdout), especially MAX(id)
        # on an empty identity table.
        return [line.split("\t") for line in result.stdout.splitlines()]

    def execute(self, statement):
        return self.query(statement)

    def file(self, sql_path, label):
        run_monitored(
            self.base + ["-f", str(sql_path)],
            self.workdir / f"pg-{label}.log", self.workdir, self.env,
        )

    def export_query(self, query, output, label):
        statement = f"\\copy ({query}) TO {sql_string(output)} WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')\n"
        sql_path = self.workdir / f"pg-export-{label}.sql"
        sql_path.write_text(statement)
        self.file(sql_path, f"export-{label}")
        if not output.is_file():
            raise RuntimeError(f"PostgreSQL export did not create {output}")


def source_metadata(h2, workdir):
    tables_path = workdir / "source-tables.csv"
    columns_path = workdir / "source-columns.csv"
    h2.export_query(
        "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES "
        "WHERE TABLE_SCHEMA='PUBLIC' AND TABLE_TYPE='BASE TABLE' "
        "AND TABLE_NAME LIKE 'TC_%' ORDER BY TABLE_NAME",
        tables_path, "tables",
    )
    h2.export_query(
        "SELECT TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION,DATA_TYPE,IS_IDENTITY,"
        "IDENTITY_BASE,IDENTITY_START,IDENTITY_INCREMENT "
        "FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA='PUBLIC' "
        "AND TABLE_NAME LIKE 'TC_%' ORDER BY TABLE_NAME,ORDINAL_POSITION",
        columns_path, "columns",
    )
    tables = [identifier(row["TABLE_NAME"]) for row in read_csv(tables_path)]
    columns = {}
    for row in read_csv(columns_path):
        table = identifier(row["TABLE_NAME"])
        identifier(row["COLUMN_NAME"])
        columns.setdefault(table, []).append(row)
    if len(tables) < 50 or "TC_POSITIONS" not in tables or "TC_DEVICES" not in tables:
        raise RuntimeError("Unexpected H2 source table inventory")
    for table in tables:
        if not columns.get(table):
            raise RuntimeError(f"Missing source columns for {table}")
    return tables, columns


def target_preflight(pg, tables, columns):
    target_tables = {row[0] for row in pg.query(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name LIKE 'tc_%'"
    )}
    source_tables = {table.lower() for table in tables}
    if not source_tables.issubset(target_tables):
        raise RuntimeError(f"PostgreSQL schema missing tables: {source_tables - target_tables}")
    target_columns = {}
    for table, column in pg.query(
        "SELECT table_name,column_name FROM information_schema.columns "
        "WHERE table_schema='public' AND table_name LIKE 'tc_%'"
    ):
        target_columns.setdefault(table, set()).add(column)
    for table in tables:
        expected = {row["COLUMN_NAME"].lower() for row in columns[table]}
        actual = target_columns.get(table.lower(), set())
        if expected != actual:
            raise RuntimeError(f"Column mismatch for {table}: missing={expected-actual}, extra={actual-expected}")
    if not pg.query("SELECT to_regclass('public.tc_route_authorizations')")[0][0]:
        raise RuntimeError("Custom route table absent from PostgreSQL schema")
    expected_db = pg.database
    if pg.query("SELECT current_database()")[0][0] != expected_db:
        raise RuntimeError("Wrong PostgreSQL database")
    for table in sorted(target_tables):
        count = int(pg.query(f"SELECT count(*) FROM public.{identifier(table)}")[0][0])
        if count != (1 if table == "tc_servers" else 0):
            raise RuntimeError(f"Target contains unexpected rows in {table}: {count}")
    if int(pg.query("SELECT count(*) FROM public.databasechangelog")[0][0]) < 30:
        raise RuntimeError("PostgreSQL Liquibase schema is not initialized")


def import_order(pg, tables):
    dependencies = {table.lower(): set() for table in tables}
    for child, parent in pg.query(
        "SELECT child.relname,parent.relname FROM pg_constraint c "
        "JOIN pg_class child ON child.oid=c.conrelid "
        "JOIN pg_class parent ON parent.oid=c.confrelid "
        "WHERE c.contype='f' AND c.connamespace='public'::regnamespace"
    ):
        if child in dependencies and parent in dependencies and child != parent:
            dependencies[child].add(parent)
    result = []
    while dependencies:
        ready = sorted(table for table, parents in dependencies.items() if not parents)
        if not ready:
            raise RuntimeError("Foreign-key dependency cycle")
        result.extend(ready)
        for table in ready:
            del dependencies[table]
        for parents in dependencies.values():
            parents.difference_update(ready)
    return result


def source_counts(h2, tables, columns, workdir):
    queries = []
    for table in tables:
        id_column = next((row for row in columns[table] if row["COLUMN_NAME"] == "ID"), None)
        numeric = id_column and id_column["DATA_TYPE"] in ("INTEGER", "BIGINT", "SMALLINT", "NUMERIC")
        id_range = 'MIN("ID") AS MIN_ID,MAX("ID") AS MAX_ID' if numeric else 'CAST(NULL AS BIGINT) AS MIN_ID,CAST(NULL AS BIGINT) AS MAX_ID'
        queries.append(f"SELECT '{table}' AS TABLE_NAME,COUNT(*) AS ROW_COUNT,{id_range} FROM PUBLIC.{table}")
    path = workdir / "source-counts.csv"
    h2.export_query(" UNION ALL ".join(queries), path, "counts")
    rows = {row["TABLE_NAME"]: row for row in read_csv(path)}
    if set(rows) != set(tables):
        raise RuntimeError("H2 source count inventory is incomplete")
    return rows


def source_projection(rows):
    expressions = []
    for row in sorted(rows, key=lambda item: int(item["ORDINAL_POSITION"])):
        name = identifier(row["COLUMN_NAME"])
        alias = name.lower()
        if row["DATA_TYPE"] == "BINARY LARGE OBJECT":
            expressions.append(
                f'CASE WHEN "{name}" IS NULL THEN NULL ELSE '\
                f"'\\x' || RAWTOHEX(CAST(\"{name}\" AS BINARY VARYING)) END AS \"{alias}\""
            )
        else:
            expressions.append(f'"{name}" AS "{alias}"')
    return ",".join(expressions)


def compare_csv(source, target, binary=False):
    source_rows = read_csv(source)
    target_rows = read_csv(target)
    if binary:
        for rows in (source_rows, target_rows):
            for row in rows:
                for key in ("publickey", "privatekey"):
                    if row.get(key):
                        row[key] = row[key].lower()
    if sorted(tuple(sorted(row.items())) for row in source_rows) != sorted(
        tuple(sorted(row.items())) for row in target_rows
    ):
        raise RuntimeError(f"Exact row comparison failed for {source.name}")


def migrate(h2, pg, workdir, tables, columns, counts):
    order = import_order(pg, tables)
    (workdir / "import-order.txt").write_text("\n".join(order) + "\n")
    source_tables = {table.lower(): table for table in tables}
    pg.execute("DELETE FROM public.tc_servers WHERE id IN (SELECT id FROM public.tc_servers)")
    results = []
    for table in order:
        disk_guard(workdir)
        source_table = source_tables[table]
        column_rows = sorted(columns[source_table], key=lambda item: int(item["ORDINAL_POSITION"]))
        column_list = ",".join(f'"{identifier(row["COLUMN_NAME"]).lower()}"' for row in column_rows)
        csv_path = workdir / f"{table}.csv"
        started = time.monotonic()
        print(f"Exporting {table}: {counts[source_table]['ROW_COUNT']} rows", flush=True)
        h2.export_query(f"SELECT {source_projection(column_rows)} FROM PUBLIC.{source_table}", csv_path, table)
        disk_guard(workdir)
        script_path = workdir / f"import-{table}.sql"
        script_path.write_text(
            "BEGIN;\nSET LOCAL statement_timeout=0;\n"
            f"\\copy public.{table} ({column_list}) FROM {sql_string(csv_path)} "
            "WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')\nCOMMIT;\n"
        )
        pg.file(script_path, f"import-{table}")
        expected = counts[source_table]
        has_numeric_id = bool(expected["MIN_ID"] or expected["MAX_ID"])
        range_sql = "min(id),max(id)" if has_numeric_id else "NULL::bigint,NULL::bigint"
        actual_count, actual_min, actual_max = pg.query(
            f"SELECT count(*),{range_sql} FROM public.{table}"
        )[0]
        if (actual_count, actual_min, actual_max) != (
            expected["ROW_COUNT"], expected["MIN_ID"], expected["MAX_ID"]
        ):
            raise RuntimeError(f"Count or ID range differs for {table}")
        if re.match(r"^tc_(user|group|device)_", table) or table == "tc_keystore":
            pg_csv = workdir / f"{table}-postgres.csv"
            pg.export_query(f"SELECT {column_list} FROM public.{table}", pg_csv, table)
            compare_csv(csv_path, pg_csv, binary=table == "tc_keystore")
            pg_csv.unlink()
        csv_bytes = csv_path.stat().st_size
        csv_path.unlink()
        row = {
            "table": table, "rows": int(actual_count), "min_id": actual_min,
            "max_id": actual_max, "csv_bytes": csv_bytes,
            "seconds": round(time.monotonic() - started, 2),
            "free_bytes": disk_guard(workdir),
        }
        results.append(row)
        (workdir / "import-results.json").write_text(json.dumps(results, indent=2) + "\n")
        print(f"Validated {table}: {actual_count} rows", flush=True)
    return results


def finish(h2, pg, workdir, tables, columns, counts, results):
    for table in tables:
        target = table.lower()
        expected = counts[table]
        range_sql = "min(id),max(id)" if expected["MIN_ID"] or expected["MAX_ID"] else "NULL::bigint,NULL::bigint"
        actual = pg.query(f"SELECT count(*),{range_sql} FROM public.{target}")[0]
        if actual != [expected["ROW_COUNT"], expected["MIN_ID"], expected["MAX_ID"]]:
            raise RuntimeError(f"Final count or ID range differs for {table}")
    invalid = int(pg.query(
        "SELECT count(*) FROM pg_constraint WHERE contype='f' "
        "AND connamespace='public'::regnamespace AND NOT convalidated"
    )[0][0])
    if invalid:
        raise RuntimeError(f"Unvalidated foreign keys: {invalid}")
    sequences = []
    for table in tables:
        for row in columns[table]:
            if row["IS_IDENTITY"] != "YES":
                continue
            name = identifier(row["COLUMN_NAME"]).lower()
            target = table.lower()
            sequence = pg.query(
                f"SELECT pg_get_serial_sequence('public.{target}','{name}')"
            )[0][0]
            if not sequence or not re.fullmatch(r"(?:public\.)?[A-Za-z][A-Za-z0-9_]*", sequence):
                raise RuntimeError(f"Invalid sequence mapping for {target}.{name}")
            maximum = pg.query(f"SELECT max({name}) FROM public.{target}")[0][0]
            source_next = int(row["IDENTITY_BASE"] or 1)
            next_id = max(int(maximum or 0) + 1, source_next)
            pg.execute(f"SELECT setval({sql_string(sequence)}::regclass,{next_id},false)")
            value, called = pg.query(f"SELECT last_value,is_called FROM {sequence}")[0]
            if int(value) != next_id or called != "f":
                raise RuntimeError(f"Sequence verification failed for {target}.{name}")
            sequences.append({"table": target, "column": name, "next_id": next_id})
    if len(sequences) < 21:
        raise RuntimeError("Too few identity sequences")
    for table in tables:
        pg.execute(f"ANALYZE public.{table.lower()}")
    h2.unchanged()
    summary = {
        "database": pg.database,
        "source_bytes": h2.size,
        "source_tables": len(tables),
        "validated_tables": len(results),
        "identity_sequences": len(sequences),
        "route_authorizations": int(pg.query("SELECT count(*) FROM public.tc_route_authorizations")[0][0]),
        "postgres_bytes": int(pg.query("SELECT pg_database_size(current_database())")[0][0]),
        "free_bytes": disk_guard(workdir),
    }
    (workdir / "sequence-results.json").write_text(json.dumps(sequences, indent=2) + "\n")
    (workdir / "validation-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=pathlib.Path, help="consistent H2 .mv.db snapshot")
    parser.add_argument("--workdir", required=True, type=pathlib.Path)
    parser.add_argument("--h2-jar", default="/opt/bnbtc-tracker/lib/h2-2.5.252.jar", type=pathlib.Path)
    parser.add_argument("--credentials", default="/etc/bnbtc-tracker/postgresql-production-credentials", type=pathlib.Path)
    parser.add_argument("--allow-tracker-running", action="store_true", help="for rehearsal only; never for final cutover")
    args = parser.parse_args()
    if args.source.suffixes[-2:] != [".mv", ".db"]:
        parser.error("source must end in .mv.db")
    source = args.source.resolve(strict=True)
    live = pathlib.Path("/var/lib/bnbtc-tracker/database.mv.db").resolve(strict=True)
    if source.samefile(live):
        parser.error("refusing to open the live H2 file")
    if not args.allow_tracker_running:
        status = subprocess.run(["systemctl", "is-active", "--quiet", "bnbtc-tracker"])
        if status.returncode == 0:
            parser.error("production tracker is running; final import requires a write freeze")
    workdir = args.workdir.resolve()
    if workdir.exists() and any(workdir.iterdir()):
        parser.error("workdir must be empty to prevent overwriting a previous run")
    workdir.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(workdir, 0o700)
    disk_guard(workdir, START_BYTES)
    h2 = H2(args.h2_jar.resolve(strict=True), source, workdir)
    pg = Pg(args.credentials.resolve(strict=True), workdir)
    tables, columns = source_metadata(h2, workdir)
    target_preflight(pg, tables, columns)
    counts = source_counts(h2, tables, columns, workdir)
    print(f"Preflight passed: {len(tables)} source tables, {disk_guard(workdir):,} free bytes", flush=True)
    results = migrate(h2, pg, workdir, tables, columns, counts)
    finish(h2, pg, workdir, tables, columns, counts, results)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"MIGRATION STOPPED: {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)
