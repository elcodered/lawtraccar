BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_events ("id","type","eventtime","deviceid","positionid","geofenceid","attributes","maintenanceid") FROM 'E:/trackerdb/rehearsal/staging/tc_events.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_events' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_events) TO 'E:/trackerdb/rehearsal/validate-tc_events.csv' WITH CSV HEADER
COMMIT;
