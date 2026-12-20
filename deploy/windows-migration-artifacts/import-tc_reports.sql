BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_reports ("id","type","description","calendarid","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_reports.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_reports' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_reports) TO 'E:/trackerdb/rehearsal/validate-tc_reports.csv' WITH CSV HEADER
COMMIT;
