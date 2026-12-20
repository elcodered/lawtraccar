BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_drivers ("id","name","uniqueid","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_drivers.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_drivers' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_drivers) TO 'E:/trackerdb/rehearsal/validate-tc_drivers.csv' WITH CSV HEADER
COMMIT;
