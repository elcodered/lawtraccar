BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_group_maintenance ("groupid","maintenanceid") FROM 'E:/trackerdb/rehearsal/staging/tc_group_maintenance.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_group_maintenance' AS table_name,count(*) AS row_count,NULL::bigint AS min_id,NULL::bigint AS max_id FROM public.tc_group_maintenance) TO 'E:/trackerdb/rehearsal/validate-tc_group_maintenance.csv' WITH CSV HEADER
COMMIT;
