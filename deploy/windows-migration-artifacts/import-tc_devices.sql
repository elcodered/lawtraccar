BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_devices ("id","name","uniqueid","lastupdate","positionid","groupid","attributes","phone","model","contact","category","disabled","status","expirationtime","motionstate","motiontime","motiondistance","overspeedstate","overspeedtime","overspeedgeofenceid","motionstreak","calendarid","motionpositionid","motionlatitude","motionlongitude") FROM 'E:/trackerdb/rehearsal/staging/tc_devices.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_devices' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_devices) TO 'E:/trackerdb/rehearsal/validate-tc_devices.csv' WITH CSV HEADER
COMMIT;
