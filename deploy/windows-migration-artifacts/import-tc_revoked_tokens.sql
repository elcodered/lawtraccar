BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_revoked_tokens ("id") FROM 'E:/trackerdb/rehearsal/staging/tc_revoked_tokens.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_revoked_tokens' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_revoked_tokens) TO 'E:/trackerdb/rehearsal/validate-tc_revoked_tokens.csv' WITH CSV HEADER
COMMIT;
