BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_servers ("id","registration","latitude","longitude","zoom","map","bingkey","mapurl","readonly","attributes","forcesettings","coordinateformat","devicereadonly","limitcommands","poilayer","announcement","disablereports","overlayurl","fixedemail") FROM 'E:/trackerdb/rehearsal/staging/tc_servers.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_servers' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_servers) TO 'E:/trackerdb/rehearsal/validate-tc_servers.csv' WITH CSV HEADER
COMMIT;
