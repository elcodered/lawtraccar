BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_groups ("id","name","groupid","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_groups.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_groups' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_groups) TO 'E:/trackerdb/rehearsal/validate-tc_groups.csv' WITH CSV HEADER
COMMIT;
