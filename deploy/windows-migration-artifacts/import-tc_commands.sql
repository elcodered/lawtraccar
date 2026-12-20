BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_commands ("id","description","type","textchannel","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_commands.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_commands' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_commands) TO 'E:/trackerdb/rehearsal/validate-tc_commands.csv' WITH CSV HEADER
COMMIT;
