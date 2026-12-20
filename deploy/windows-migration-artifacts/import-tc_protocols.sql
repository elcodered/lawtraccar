BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_protocols ("id","protocol","port","transport") FROM 'E:/trackerdb/rehearsal/staging/tc_protocols.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_protocols' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_protocols) TO 'E:/trackerdb/rehearsal/validate-tc_protocols.csv' WITH CSV HEADER
COMMIT;
