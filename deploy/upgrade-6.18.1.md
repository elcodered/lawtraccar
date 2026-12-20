# Customized Traccar 6.18.1 upgrade

Prepared December 16, 2026 from server tag `v6.18.1` (`2129b16ddc61affe39c923c2918a968ff0c11726`) and its pinned web submodule (`df09832aafc57b70828acb9973c9b09cd486c850`).

The server was merged against the previously integrated upstream revision `5357b171de1fbdcd0e8161b52b107dd406317660`; the web merge used its pinned revision `09c926c245bb3e30d0f70f9541da4637e15496ee`.

Preserved custom route authorization/deviation features, multiline geofences, route drawing history and merging, assignment views, trip summaries/rankings, branding, login flow, and existing Running/Parked/offline display behavior. Adapted custom geofence/notification permission queries and the optimized trip-summary SQL to the 6.18.1 storage APIs. Retained the custom geofence editor/page where the upstream layout refactor conflicted.

The already-applied early `changelog-6.18.0` remains unchanged. New points tables and the conditional TimescaleDB step are in `changelog-bnbtc-upgrade-6.18.1.xml`, included after the existing custom migrations. This prevents silently skipping new tables under the previously recorded migration ID.

Validation before deployment:

- Server `test assemble`: 635 tests, zero failures/errors.
- Web production build and existing notification-assignment/route-clearance test files passed.
- Merge-conflict files passed ESLint after resolution. Full lint identified a pre-existing login fetch-cleanup warning and missing optional demo dependencies; production source has no lint errors.
- Separate PostgreSQL database `skypro_upgrade_6181` used current configuration/custom records and 5,062 sampled/latest positions. All protocol transports were disabled; HTTP bound to loopback port 18084, external notification channels disabled.
- Candidate startup applied the additive migration, and subsequent restart was idempotent. Normal copied-administrator access checked devices, groups, geofences, positions, route authorizations, points, notification assignments, and trip/summary/stop/event reports. Test credentials were changed only inside this isolated database.

Recovery files: `/var/backups/bnbtc-tracker/upgrade-6.18.1-20261216/`. Contains a consistent PostgreSQL custom-format dump, current server JAR/dependencies, schema, templates, configuration, and previous web assets. `COMPLETE` confirms dump completion and readable archive inventory. Production database remains PostgreSQL; this upgrade does not migrate or replace it.

Application rollback: stop `bnbtc-tracker`, restore the previous JAR, library directory, schema, templates and web entry/service-worker files from the recovery directory, then start the service and check `/api/server`. The new points tables can remain when rolling back the application; no existing application tables are removed by the upgrade migration. Do not restore the database dump automatically, as doing so would discard tracking writes received after the backup.

The database dump is a recovery option if a separate, reviewed database restoration becomes necessary. Keep the isolated test database and recovery directory until post-deployment acceptance is complete. Do not point the candidate at production or enable its protocol listeners.

Deployment completed December 16, 2026 at approximately 13:48 UTC. Production HTTPS `/api/server` reports `6.18.1`; index and service worker match the tested build. Checked record counts were unchanged: 7 users, 214 devices, 10 groups, 8 geofences, 2 notifications, 3 route authorizations, 259 user/device links and 232 device/geofence links. All 267 existing enabled protocol configurations were retained; upstream added the Accent listener on port 5269.

Post-restart verification found 325 position reports in the sampled journal and 150 devices with communication in the previous two minutes. Connection resets still occurred after the upgrade; 6.18.1 is not a confirmed fix for the original intermittent connection-status symptom. The existing status presentation was preserved.
