BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_actions ("id","actiontime","address","userid","actiontype","objecttype","objectid","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_actions.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_actions' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_actions) TO 'E:/trackerdb/rehearsal/validate-tc_actions.csv' WITH CSV HEADER
COMMIT;
