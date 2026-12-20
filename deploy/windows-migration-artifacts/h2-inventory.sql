-- Run using DBeaver connection H2-Nov21-readonly (not PostgreSQL-Nov21-session).
-- Source JDBC URL: jdbc:h2:file:E:/trackerdb/database-20261121;IFEXISTS=TRUE;ACCESS_MODE_DATA=r
SELECT TABLE_NAME
FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_SCHEMA = 'PUBLIC' AND TABLE_TYPE = 'BASE TABLE'
ORDER BY TABLE_NAME;

SELECT 'devices' AS item, COUNT(*) AS rows FROM TC_DEVICES
UNION ALL SELECT 'groups', COUNT(*) FROM TC_GROUPS
UNION ALL SELECT 'geofences', COUNT(*) FROM TC_GEOFENCES
UNION ALL SELECT 'users', COUNT(*) FROM TC_USERS;

-- The November backup has no TC_ROUTE_AUTHORIZATIONS table.
-- Its missing-table error was confirmed separately; do not report zero as a source count.
