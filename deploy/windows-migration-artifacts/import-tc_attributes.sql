BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_attributes ("id","description","type","attribute","expression","priority") FROM 'E:/trackerdb/rehearsal/staging/tc_attributes.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_attributes' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_attributes) TO 'E:/trackerdb/rehearsal/validate-tc_attributes.csv' WITH CSV HEADER
COMMIT;
