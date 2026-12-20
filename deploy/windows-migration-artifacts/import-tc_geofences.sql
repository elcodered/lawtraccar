BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_geofences ("id","name","description","area","attributes","calendarid") FROM 'E:/trackerdb/rehearsal/staging/tc_geofences.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_geofences' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_geofences) TO 'E:/trackerdb/rehearsal/validate-tc_geofences.csv' WITH CSV HEADER
COMMIT;
