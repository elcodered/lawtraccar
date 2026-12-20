BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_commands_queue ("id","deviceid","type","textchannel","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_commands_queue.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_commands_queue' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_commands_queue) TO 'E:/trackerdb/rehearsal/validate-tc_commands_queue.csv' WITH CSV HEADER
COMMIT;
