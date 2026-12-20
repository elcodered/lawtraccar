# Production database performance and migration plan

Status: Production migration preparation underway 2026-12-08. KVM4 is active;
the live tracker remains on H2 pending a final fresh-data transfer and cutover.

## Production progress (2026-12-08)

- KVM4 verified on the server: 4 vCPUs, about 15 GiB RAM, 200 GB disk,
  approximately 136 GiB initially free. PostgreSQL 18.6 was already running.
- Created isolated `skyprotracker_prod` PostgreSQL role/database and a separate
  candidate Traccar config. The live config still points to H2. Liquibase
  initialized the exact application schema: 53 public tables, 39 changesets,
  route authorizations present, geofence area `text`. Its 274 columns matched
  the Windows rehearsal PostgreSQL schema column for column.
- Reviewed the Windows migration scripts and verified the uploaded checksums.
  Adapted and tested a Linux importer using a synthetic H2/PostgreSQL transfer
  with text, timestamp, boolean, and binary values.
- First stop attempt exceeded systemd's 90-second limit, so it was aborted and
  H2 resumed. The incomplete backup was deleted. Extended the service's stop
  timeout to 10 minutes and added a clean-stop check to the cutover script.
- Second stop was clean. A 33,762,664,448-byte consistent H2 snapshot matched
  the stopped source SHA-256. It contained 51 application tables, 54,093,744
  positions, 177 devices, 9 geofences, 7 users, and 3 route authorizations.
- All 51 tables imported and matched row counts/ID ranges; relevant link and
  binary fields matched row contents. Final sequence validation initially
  stopped on an empty-table NULL parsing bug. The cutover script restored H2,
  and the public API returned 200. Fixed the parser and completed final
  validation: 21 sequences, all 51 tables, 3 route authorizations, no invalid
  foreign keys. PostgreSQL copy size was 24,414,017,215 bytes. A separate
  loopback-only tracker started against that copy and passed authenticated API
  counts, including all three route authorizations. It was then stopped and
  protocol settings restored.
- That PostgreSQL copy became stale when H2 resumed. Saved aggregate validation
  artifacts, then removed the stale copy and snapshot. Recreated the empty
  database and initialized the same schema. Next step: final consistent H2
  snapshot, full transfer, validation, and production switch.

## Phase 1 progress (2026-12-08)

- Production tracker and nginx remained active throughout these checks; `/api/health` returned 200 after the nginx reload.
- H2 database file is about 32 GiB and the server has about 23 GiB free. A same-disk full migration rehearsal is not yet appropriately sized.
- A short disk sample showed high I/O wait, but does not establish the duration or cause of an individual Save request.
- Added a write-request timing log for the production app at `/var/log/nginx/app-save-timing.log`. It records method, path without query parameters, HTTP status, total request time, and upstream response time. It does not record request bodies or IP addresses. The nginx config passed `nginx -t` and reloaded successfully. A 14-day log rotation rule is installed.
- No new device or geofence write appeared during this observation window. The next measurement is to inspect real Save requests as they occur and compare request time with disk activity. Do not create test devices or modify user data just for a timing sample.
- The prior day's access logs show 111 device/group/geofence POST or PUT requests: 104 HTTP 200 and 7 HTTP 499 (client closed the connection). Those logs lack request durations, so they cannot establish which operation was slow or whether an HTTP 499 write committed.
- PostgreSQL 18 is already running on this host, but its data directory is on the same disk with only about 23 GiB free. Do not import the 32 GiB H2 database there without separate capacity planning. The tracker media directory is currently empty; configuration and custom route schema still need migration checks.
- Later on 2026-12-08, the older 2026-11-21 H2 backup was copied to the user's Windows 11 PC at `E:\trackerdb\database-20261121.mv.db`. The Windows SHA-256 shown by the user matched the server checksum (`88a62a0c7968fb9cde32d025b2341332f82e2344ef6dcc6309a2957e4d377a2f`). At the user's request, only that old server-side backup file was removed. Server free space increased to about 38 GiB; the live H2 database was not touched. This is an older snapshot, so prepare a fresh, tested recovery copy before any future database cutover.
- Capacity rechecked on 2026-12-08: 38 GiB free on the 100 GB VPS, live H2 file 33,823,559,680 bytes (31.5 GiB), PostgreSQL 18 running on the same disk. Several existing PostgreSQL databases belong to other applications; do not alter them. The live tracker remains on H2.

## Windows 11 rehearsal before production migration

### Rehearsal result received 2026-12-08

The user supplied a Windows Codex agent's full text report for the isolated
`tracker_rehearsal_20261121` database. The underlying scripts and evidence CSV/
JSON files remain on the user's Windows PC and have not been independently
reviewed here. The report states:

- The November H2 source has 52 tables including two Liquibase metadata tables;
  50 application tables were transferred. All table counts and numeric ID
  ranges matched, as did all 29 permission/device/group link tables by row
  content. Foreign keys remained validated, binary keys roundtripped, and 21
  PostgreSQL ID sequences were repaired and verified.
- 31,157,861 positions, 194,881 events, 81 devices, 6 groups, 4 geofences,
  and 6 users migrated. The source predates `TC_ROUTE_AUTHORIZATIONS`; the new
  PostgreSQL schema includes it with zero rehearsal rows. The custom geofence
  area column is PostgreSQL `text`.
- The transfer and preparation took 20 minutes 16 seconds on the Windows PC.
  The final PostgreSQL database was 14,103,516,863 bytes. A locally started
  tracker passed authenticated API read tests against that PostgreSQL copy;
  browser UI and a complete write/business acceptance test remain outstanding.
- PostgreSQL 18.1 data resides on Windows `C:`. The agent reported 108.5 GB
  free there after the test and stopped the local tracker. Production was not
  changed by the rehearsal.

Current production H2 size was 34,130,980,864 bytes and server free space
40,213,823,488 bytes at the latest read. The old H2 snapshot was 16,498,962,432
bytes and its PostgreSQL copy was 14,103,516,863 bytes. Scaling that ratio
suggests roughly 29 GB for the current PostgreSQL data, but this is only a
planning estimate; indexes, WAL, growth and the changed data mix can vary.
The existing VPS cannot safely hold a fresh H2 recovery copy and a PostgreSQL
import alongside the live H2 database. For a same-host cutover with rollback
headroom, expand storage first (the user's authorized KVM4 upgrade would add
capacity) or provide a separate database host/storage volume.

Capacity rechecked later on 2026-12-08: live H2 34,130,980,864 bytes, root
filesystem 102,915,489,792 bytes total with 40,144,072,704 bytes available.
Hostinger currently lists KVM4 with a 200 GB disk; after an upgrade, an
approximately 100 GB increase would yield around 140 GB free before migration,
subject to actual filesystem expansion and unchanged other usage. This is a
reasonable capacity target for a roughly 29 GB PostgreSQL copy plus one local
34 GB H2 recovery copy, WAL, and growth if large intermediate exports are kept
off the VPS or removed after verification. It is not a guaranteed final size.
The local agent's 250–300 GB total-disk recommendation is a conservative
longer-term growth target, not evidence that KVM4's 200 GB disk is insufficient
for this migration. Gate the import on measured post-upgrade free space and a
free-space watchdog; stop if the actual PostgreSQL copy or WAL grows beyond
the planned headroom. Do not attempt a full import on the current 100 GB disk.

Before production migration: review the Windows transfer script and validation
artifacts; obtain a fresh consistent source and recovery copy; test the route
authorization table and current custom schema; complete write and browser UI
acceptance tests; verify actual post-upgrade capacity; schedule a short write
freeze and cutover; retain H2 for rollback. The 20-minute local duration is
not a production outage estimate.

### Optional hosted frontend test using the Windows rehearsal database

The production Nginx site serves static assets from `/var/www/skypro-tracker`
and forwards `/api/` and `/api/socket` to the live tracker on
`127.0.0.1:8082`. Do not change that site's API route for testing. A separate
HTTPS test hostname can serve the same frontend assets and forward its API to
the Windows rehearsal tracker (bound to Windows localhost) through a reverse
SSH tunnel. The tunnel can bind only to server loopback (`127.0.0.1:18083`);
production `sshd` currently permits TCP forwarding with `GatewayPorts no`.
Windows PostgreSQL stays on localhost and is never exposed publicly. The test
tracker must retain disabled protocol listeners and external notifications.

Prerequisites: a dedicated test DNS name resolving to this VPS, TLS for that
name, a locally running Windows test tracker connected only to
`tracker_rehearsal_20261121`, a persistent SSH tunnel, and access control for
the test site. The test will be unavailable when the Windows PC or tunnel is
off. Round-trip latency will include the home connection and cannot predict
same-host production database performance. UI/write tests can safely modify
the isolated rehearsal copy. No production Nginx or database changes have
been made for this option.

1. User confirmed over 100 GB free on `E:` and PostgreSQL already installed on Windows 11. Still measure the free space and PostgreSQL data-directory location immediately before a full import. Allow room for the existing 15 GiB November backup, a PostgreSQL copy (size unknown until tested), indexes and WAL, and comfortable free space. Do not start an import if available space is marginal.
2. Use the verified November 21 H2 backup at `E:\trackerdb\database-20261121.mv.db` as a **read-only source**. Obtain the same H2 JDBC version as production (`h2-2.5.252.jar`) and confirm the backup opens and its table inventory. It contains real production information; keep the local PostgreSQL server bound to localhost and protect credentials.
3. Create an isolated PostgreSQL test database on Windows. Initialize the schema from the exact production application release and its custom changelogs, including expanded geofence areas and `tc_route_authorizations`. Do not point the test instance at production or permit tracker connections to it.
4. Rehearse data transfer into that isolated database. DBeaver Community can transfer table data between H2 and PostgreSQL, but its generated schema is not a substitute for the application's Liquibase schema, and auto-generated ID sequences must be corrected after copying. Start with a small table to verify type mapping, then perform the full transfer. Validate each table's row count and key ranges, users, devices, group links, geofences, permissions, position/event history, route authorizations, and ID sequences. Test representative reports and adding a test device **only in the isolated copy**.
5. Record transfer duration, resulting PostgreSQL size, errors, and the spare disk needed. Use these results to decide whether Hostinger KVM4 is required for a same-host production import. With 38 GiB free now, production import on the existing disk is not safe.
6. After rehearsal, obtain a **fresh, consistent** H2 recovery copy for the final cutover. The November backup cannot substitute for recent data. Plan a write freeze/short outage for the final consistent transfer; do not promise zero downtime with a single embedded H2 writer. Keep H2 intact for rollback until PostgreSQL has been validated.

Reference: https://www.traccar.org/backup/ recommends stopping Traccar before copying an H2 database file. https://www.traccar.org/postgresql/ documents PostgreSQL configuration. This rehearsal does not change the running production service.

## Why this is planned

Device add and edit requests sometimes take long enough that users question whether Save worked. The web form now shows **Saving…**, blocks repeat clicks, and confirms success or failure after the API responds. This improves feedback but cannot shorten a slow database write.

Production currently uses the embedded H2 database at `/var/lib/bnbtc-tracker/database.mv.db`. On 2026-12-07, that file was about 31 GiB, with about 23 GiB free on the server. A diagnostic thread dump showed H2 MVStore compaction reading database pages, and disk I/O wait was high during observation. These findings make database I/O a likely contributor, but request timing has not yet proved it is the only cause. Network latency and application queries should also be measured before migration.

Traccar recommends a production database instead of H2 and recommends PostgreSQL, optionally with TimescaleDB, for larger installations:

- https://www.traccar.org/optimization/
- https://www.traccar.org/postgresql/

## Next-session work

1. Record actual response times for device POST and PUT requests, including application processing and database wait, during both normal and slow periods. Check concurrent tracker write volume, disk latency, and H2 compaction activity.
2. Inventory tables, row counts, custom schema changes, reports, and how far back location history must remain available. Choose a retention policy with the user before deleting any history.
3. Size PostgreSQL/TimescaleDB and storage from the measured workload. The current server's free space is less than the size of the H2 file, so do not attempt a same-disk copy without adding capacity or using a separate database host.
4. Prepare a tested recovery copy and a rehearsal migration. Verify users, devices, groups, permissions, geofences, notifications, history, custom route tables, and report results.
5. Plan a short production cutover, stop writes, transfer the final changes, switch the database connection, and validate API health, device ingestion, device saves, and report queries. Keep a rollback path until the new database is stable.
6. Re-measure device Save latency after cutover. If it remains slow, profile the specific API and SQL path before changing application behavior.

The user's 2026-12-07 instruction not to create a backup applied to the web-only deployment. Database migration is a separate operation involving the sole production data store; confirm recovery and retention requirements before cutover.
