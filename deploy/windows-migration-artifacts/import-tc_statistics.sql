BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_statistics ("id","capturetime","activeusers","activedevices","requests","messagesreceived","messagesstored","attributes","mailsent","smssent","geocoderrequests","geolocationrequests","protocols") FROM 'E:/trackerdb/rehearsal/staging/tc_statistics.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_statistics' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_statistics) TO 'E:/trackerdb/rehearsal/validate-tc_statistics.csv' WITH CSV HEADER
COMMIT;
