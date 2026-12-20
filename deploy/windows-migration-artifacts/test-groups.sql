BEGIN;
\copy public.tc_groups ("id","name","groupid","attributes") FROM 'E:/trackerdb/rehearsal/staging/tc_groups-trial.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT "id","name","groupid","attributes" FROM public.tc_groups ORDER BY id) TO 'E:/trackerdb/rehearsal/staging/tc_groups-roundtrip.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
ROLLBACK;
