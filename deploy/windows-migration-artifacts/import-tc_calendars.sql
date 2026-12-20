BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_calendars ("id","name","data","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_calendars.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_calendars' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_calendars) TO 'E:/trackerdb/rehearsal/validate-tc_calendars.csv' WITH CSV HEADER
COMMIT;
