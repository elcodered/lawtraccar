BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_group_driver ("groupid","driverid") FROM 'E:/trackerdb/rehearsal/staging/tc_group_driver.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_group_driver' AS table_name,count(*) AS row_count,NULL::bigint AS min_id,NULL::bigint AS max_id FROM public.tc_group_driver) TO 'E:/trackerdb/rehearsal/validate-tc_group_driver.csv' WITH CSV HEADER
COMMIT;
