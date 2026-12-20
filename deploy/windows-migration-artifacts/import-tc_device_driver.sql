BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_device_driver ("deviceid","driverid") FROM 'E:/trackerdb/rehearsal/staging/tc_device_driver.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_device_driver' AS table_name,count(*) AS row_count,NULL::bigint AS min_id,NULL::bigint AS max_id FROM public.tc_device_driver) TO 'E:/trackerdb/rehearsal/validate-tc_device_driver.csv' WITH CSV HEADER
COMMIT;
