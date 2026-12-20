BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_orders ("id","uniqueid","description","fromaddress","toaddress","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_orders.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_orders' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_orders) TO 'E:/trackerdb/rehearsal/validate-tc_orders.csv' WITH CSV HEADER
COMMIT;
