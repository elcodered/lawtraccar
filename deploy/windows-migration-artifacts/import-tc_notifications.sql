BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_notifications ("id","type","attributes","always","calendarid","notificators","commandid","description") FROM 'E:/trackerdb/rehearsal/staging/tc_notifications.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_notifications' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_notifications) TO 'E:/trackerdb/rehearsal/validate-tc_notifications.csv' WITH CSV HEADER
COMMIT;
