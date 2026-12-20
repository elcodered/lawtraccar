#!/usr/bin/env python3
"""Briefly start a separate loopback-only tracker against the imported PG copy."""

import json
import os
import pathlib
import pwd
import secrets
import signal
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from xml.sax.saxutils import escape


def main():
    credentials = dict(
        line.split("=", 1)
        for line in pathlib.Path("/etc/bnbtc-tracker/postgresql-production-credentials").read_text().splitlines()
    )
    if credentials["database"] != "skyprotracker_prod":
        raise RuntimeError("Unexpected PostgreSQL database")
    env = dict(os.environ, PGPASSWORD=credentials["password"])
    psql_base = [
        "psql", "-X", "-w", "-h", "127.0.0.1", "-U", credentials["user"],
        "-d", credentials["database"], "-v", "ON_ERROR_STOP=1", "-Atqc",
    ]

    def sql(statement):
        result = subprocess.run(psql_base + [statement], env=env, capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError(result.stderr.strip())
        return result.stdout.strip()

    if sql("SELECT to_regclass('public._skypro_smoke_protocols')"):
        raise RuntimeError("Previous smoke backup table exists")
    if not pathlib.Path(
        "/var/backups/bnbtc-tracker/h2-to-postgresql-work-20261208T142017Z/validation-summary.json"
    ).is_file():
        raise RuntimeError("Validated candidate summary is missing")
    if subprocess.run(["systemctl", "is-active", "--quiet", "bnbtc-tracker"]).returncode:
        raise RuntimeError("Production H2 tracker is not active")
    if subprocess.run(["ss", "-lnt", "sport", "=", ":8083"], capture_output=True, text=True).stdout.count(":8083"):
        raise RuntimeError("Test web port 8083 is occupied")

    config_path = pathlib.Path("/etc/bnbtc-tracker/pg-smoke.xml")
    runtime_path = pathlib.Path("/var/lib/bnbtc-tracker/pg-smoke-runtime")
    if config_path.exists():
        raise RuntimeError("Smoke config already exists")
    if runtime_path.exists():
        raise RuntimeError("Smoke runtime already exists")
    runtime_path.mkdir(mode=0o700)
    tracker = pwd.getpwnam("bnbtc-tracker")
    os.chown(runtime_path, tracker.pw_uid, tracker.pw_gid)
    (runtime_path / "templates").symlink_to("/opt/bnbtc-tracker/templates", target_is_directory=True)
    entries = {
        "database.driver": "org.postgresql.Driver",
        "database.url": "jdbc:postgresql://127.0.0.1:5432/skyprotracker_prod",
        "database.user": credentials["user"],
        "database.changelog": "/opt/bnbtc-tracker/schema/changelog-master.xml",
        "web.address": "127.0.0.1",
        "web.port": "8083",
        "web.path": "/var/www/bnbtc-tracker",
        "protocols.enable": "__skypro_smoke_none__",
        "protocols.defaultTransport": "DISABLED",
        "notificator.types": "web",
        "notification.expiration.user": "false",
        "notification.expiration.device": "false",
        "server.statistics": "",
        "geocoder.enable": "false",
        "geolocation.enable": "false",
        "forward.enable": "false",
        "logger.file": "/var/lib/bnbtc-tracker/pg-smoke.log",
    }
    content = ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE properties SYSTEM "http://java.sun.com/dtd/properties.dtd">', "<properties>"]
    content += [f'  <entry key="{key}">{escape(value)}</entry>' for key, value in entries.items()]
    content.append("</properties>")
    config_path.write_text("\n".join(content) + "\n")
    os.chown(config_path, 0, tracker.pw_gid)
    os.chmod(config_path, 0o640)

    token = secrets.token_urlsafe(32)
    app_env = dict(
        os.environ,
        CONFIG_USE_ENVIRONMENT_VARIABLES="true",
        DATABASE_DRIVER="org.postgresql.Driver",
        DATABASE_URL="jdbc:postgresql://127.0.0.1:5432/skyprotracker_prod?ApplicationName=Skypro-PG-Smoke",
        DATABASE_USER=credentials["user"],
        DATABASE_PASSWORD=credentials["password"],
        WEB_SERVICE_ACCOUNT_TOKEN=token,
        PROTOCOLS_ENABLE="__skypro_smoke_none__",
        PROTOCOLS_DEFAULT_TRANSPORT="DISABLED",
        NOTIFICATOR_TYPES="web",
        FORWARD_ENABLE="false",
        GEOCODER_ENABLE="false",
        GEOLOCATION_ENABLE="false",
        SERVER_STATISTICS="",
    )
    process = None
    try:
        sql("CREATE TABLE public._skypro_smoke_protocols AS SELECT id,transport FROM public.tc_protocols; UPDATE public.tc_protocols SET transport='DISABLED'")
        with pathlib.Path("/var/backups/bnbtc-tracker/pg-smoke-console.log").open("w") as log:
            def drop_privileges():
                os.setgid(tracker.pw_gid)
                os.setuid(tracker.pw_uid)

            process = subprocess.Popen(
                ["java", "-Xmx1g", "-Duser.timezone=UTC", "-jar", "/opt/bnbtc-tracker/tracker-server.jar", str(config_path)],
                cwd=runtime_path, env=app_env, stdout=log, stderr=subprocess.STDOUT,
                preexec_fn=drop_privileges,
            )
            deadline = time.monotonic() + 90
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("Smoke tracker exited during startup")
                try:
                    with urllib.request.urlopen("http://127.0.0.1:8083/api/server", timeout=2) as response:
                        if response.status == 200:
                            break
                except (urllib.error.URLError, TimeoutError):
                    time.sleep(1)
            else:
                raise RuntimeError("Smoke tracker did not become ready")
            counts = {}
            for endpoint in ("devices", "groups", "geofences", "users", "route-authorizations"):
                request = urllib.request.Request(
                    f"http://127.0.0.1:8083/api/{endpoint}?all=true",
                    headers={"Authorization": f"Bearer {token}"},
                )
                with urllib.request.urlopen(request, timeout=15) as response:
                    counts[endpoint] = len(json.load(response))
            expected = {"devices": 177, "groups": 10, "geofences": 9, "users": 7, "route-authorizations": 3}
            if counts != expected:
                raise RuntimeError(f"API counts differ: {counts}")
            print("PostgreSQL candidate API smoke passed:", counts, flush=True)
    finally:
        if process and process.poll() is None:
            process.send_signal(signal.SIGTERM)
            try:
                process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        sql("UPDATE public.tc_protocols p SET transport=b.transport FROM public._skypro_smoke_protocols b WHERE p.id=b.id; DROP TABLE public._skypro_smoke_protocols")
        config_path.unlink(missing_ok=True)
        shutil.rmtree(runtime_path)


if __name__ == "__main__":
    main()
