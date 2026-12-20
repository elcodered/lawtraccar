BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_keystore ("id","publickey","privatekey") FROM 'E:/trackerdb/rehearsal/staging/tc_keystore.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_keystore' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_keystore) TO 'E:/trackerdb/rehearsal/validate-tc_keystore.csv' WITH CSV HEADER
COMMIT;
