BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_user_attribute ("userid","attributeid") FROM 'E:/trackerdb/rehearsal/staging/tc_user_attribute.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_user_attribute' AS table_name,count(*) AS row_count,NULL::bigint AS min_id,NULL::bigint AS max_id FROM public.tc_user_attribute) TO 'E:/trackerdb/rehearsal/validate-tc_user_attribute.csv' WITH CSV HEADER
COMMIT;
