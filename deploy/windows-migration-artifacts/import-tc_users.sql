BEGIN;
SET LOCAL statement_timeout=0;
\copy public.tc_users ("id","name","email","hashedpassword","salt","readonly","administrator","map","latitude","longitude","zoom","attributes","coordinateformat","disabled","expirationtime","devicelimit","userlimit","devicereadonly","phone","limitcommands","login","poilayer","disablereports","fixedemail","totpkey","temporary") FROM 'E:/trackerdb/rehearsal/staging/tc_users.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT 'tc_users' AS table_name,count(*) AS row_count,min(id) AS min_id,max(id) AS max_id FROM public.tc_users) TO 'E:/trackerdb/rehearsal/validate-tc_users.csv' WITH CSV HEADER
COMMIT;
