BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_user_group ("userid","groupid") FROM 'E:/trackerdb/rehearsal/staging/tc_user_group.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_user_group' AS table_name,count(*) AS row_count,NULL::bigint AS min_id,NULL::bigint AS max_id FROM public.tc_user_group) TO 'E:/trackerdb/rehearsal/validate-tc_user_group.csv' WITH CSV HEADER
COMMIT;
