\set ON_ERROR_STOP on
\pset pager off
\o E:/trackerdb/rehearsal/postgres-preflight.txt
SELECT version();
SHOW data_directory;
SHOW port;
SHOW listen_addresses;
SELECT pg_size_pretty(sum(pg_database_size(oid))) AS existing_databases_size FROM pg_database;
SELECT count(*) AS existing_rehearsal_database FROM pg_database WHERE datname = 'tracker_rehearsal_20261121';
SELECT count(*) AS non_loopback_host_auth_rules
FROM pg_hba_file_rules
WHERE type LIKE 'host%' AND auth_method <> 'reject'
  AND address NOT IN ('127.0.0.1', '::1', '::0:1')
  AND error IS NULL;
\o
\echo Preflight saved to E:/trackerdb/rehearsal/postgres-preflight.txt
