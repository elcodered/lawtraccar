BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_positions ("id","protocol","deviceid","servertime","devicetime","fixtime","valid","latitude","longitude","altitude","speed","course","address","attributes","accuracy","network","geofenceids") FROM 'E:/trackerdb/rehearsal/staging/tc_positions.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_positions' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_positions) TO 'E:/trackerdb/rehearsal/validate-tc_positions.csv' WITH CSV HEADER
COMMIT;
