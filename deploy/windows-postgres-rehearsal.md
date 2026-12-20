# Windows 11 H2 to PostgreSQL rehearsal

This test uses the **November 21, 2026 backup** already stored at
`E:\trackerdb\database-20261121.mv.db`. Production remains on H2 during the
rehearsal. The old backup is suitable for testing the migration procedure, not
for the final production cutover.

The user confirmed more than 100 GB free on `E:` and PostgreSQL installed on
Windows. Check where PostgreSQL stores its data: if it is on `C:`, free space on
`E:` does not help the import. Do not run a full import until the destination
drive has sufficient free space.

## Phase 1: Open and inventory the H2 backup

1. In PowerShell, download the H2 driver used by this tracker release:

   ```powershell
   scp root@app.skyprotracker.com:/opt/bnbtc-tracker/lib/h2-2.5.252.jar E:\trackerdb\
   ```

2. Install DBeaver Community if it is not already installed. Add an **H2
   Embedded** connection. In its driver settings, select the downloaded
   `E:\trackerdb\h2-2.5.252.jar` as the H2 library. Use this JDBC URL:

   ```text
   jdbc:h2:file:E:/trackerdb/database-20261121;IFEXISTS=TRUE;ACCESS_MODE_DATA=r
   ```

   Use user `sa` and an empty password. The URL deliberately omits `.mv.db`.
   `IFEXISTS=TRUE` prevents an accidental empty database from being created;
   `ACCESS_MODE_DATA=r` opens the backup read-only.

3. In DBeaver's H2 SQL editor, run the following inventory. Share only the
   counts or any error message, not account or location records:

   ```sql
   SELECT TABLE_NAME
   FROM INFORMATION_SCHEMA.TABLES
   WHERE TABLE_SCHEMA = 'PUBLIC' AND TABLE_TYPE = 'BASE TABLE'
   ORDER BY TABLE_NAME;

   SELECT 'devices' AS item, COUNT(*) AS rows FROM TC_DEVICES
   UNION ALL SELECT 'groups', COUNT(*) FROM TC_GROUPS
   UNION ALL SELECT 'geofences', COUNT(*) FROM TC_GEOFENCES
   UNION ALL SELECT 'users', COUNT(*) FROM TC_USERS;
   ```

   The November backup was opened successfully on 2026-12-08. It contains 81
   devices, 6 groups, 4 geofences, and 6 users. It has **no**
   `TC_ROUTE_AUTHORIZATIONS` table; this backup predates that feature. Do not
   treat the missing table as zero rows in a newer production snapshot. The
   final migration must include and validate it from the fresh source.

4. Confirm a local PostgreSQL connection in DBeaver to `localhost:5432`.
   A nonprivileged PostgreSQL user may not read `data_directory` through SQL.
   On Windows, inspect the local PostgreSQL service path in PowerShell instead:

   ```powershell
   Get-CimInstance Win32_Service | Where-Object Name -like 'postgresql*' | Select-Object Name,PathName
   ```

   The `-D` argument in the service path identifies the data directory and
   therefore the drive that needs import space. Create a new, isolated test
   database for the rehearsal. Do not connect this
   test database to the production tracker or expose PostgreSQL to the internet.

   Before importing, run this in the **PostgreSQL** connection and record the
   results:

   ```sql
   SELECT current_database();
   SELECT table_name
   FROM information_schema.tables
   WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
   ORDER BY table_name;
   ```

   An empty target still needs the exact application schema. A populated target
   must be checked before deciding whether to import or create a fresh test
   database.

   On 2026-12-08, the PostgreSQL rehearsal database returned 53 `public` base
   tables, including `databasechangelog` and `databasechangeloglock`. Before
   transferring data, check that source tables in the target are empty and the
   custom schema is present:

   ```sql
   SELECT 'devices' AS item, COUNT(*) AS rows FROM public.tc_devices
   UNION ALL SELECT 'groups', COUNT(*) FROM public.tc_groups
   UNION ALL SELECT 'geofences', COUNT(*) FROM public.tc_geofences
   UNION ALL SELECT 'users', COUNT(*) FROM public.tc_users;

   SELECT to_regclass('public.tc_route_authorizations') AS route_table;

   SELECT data_type
   FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'tc_geofences'
     AND column_name = 'area';
   ```

   Do not copy H2's `DATABASECHANGELOG` or `DATABASECHANGELOGLOCK` data over an
   initialized PostgreSQL schema. Those tables record the PostgreSQL Liquibase
   state; transfer the application `TC_*` data only after validating mappings.

   Subsequent user screenshots showed the PostgreSQL rehearsal already contains
   81 devices, 6 groups, 4 geofences, and 6 users, matching the November H2
   snapshot. `tc_route_authorizations` exists in PostgreSQL and
   `tc_geofences.area` is `text`. **Do not run another import into this target.**
   First determine how it was populated, compare all table counts and key
   ranges, and check sequences and application behavior. The November H2
   source does not have route authorizations, so the target's route table is
   expected to be empty for this rehearsal.

   PostgreSQL history inventory: `tc_positions` has 31,157,861 rows, ID range
   1–31,158,025; `tc_events` has 194,881 rows, ID range 1–194,881. The H2
   November source returned exactly the same two counts and ID ranges on
   2026-12-08. Matching counts and ID ranges are necessary checks, not complete
   proof of row equality. Next check association tables, imported row samples,
   all ID sequences, and actual application behavior against the rehearsal DB.

## Phase 2: Transfer and validate

Prepare the exact Traccar/Liquibase PostgreSQL schema, including the custom
route changes, before importing data. Test one small table and its data types
first. Then migrate the complete backup. Compare every table's row count and
important ID ranges, check permissions and group links, repair PostgreSQL ID
sequences, and test the tracker only against the isolated copy. Record duration,
PostgreSQL size, and free space. Do not use DBeaver's generated table definitions
as a substitute for the application's schema.

The production cutover needs a fresh, consistent H2 recovery copy and a short
write freeze. The old November backup cannot be used as the final source.

References:

- https://www.traccar.org/backup/
- https://www.traccar.org/postgresql/
- https://h2database.com/html/features.html
- https://dbeaver.com/docs/dbeaver/Driver-Manager/
- https://dbeaver.com/docs/dbeaver/Data-migration/
