BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_maintenances ("id","name","type","start","period","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_maintenances.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_maintenances' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_maintenances) TO 'E:/trackerdb/rehearsal/validate-tc_maintenances.csv' WITH CSV HEADER
COMMIT;
