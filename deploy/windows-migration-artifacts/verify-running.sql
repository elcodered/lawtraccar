\copy (SELECT datname,count(*) AS connections FROM pg_stat_activity WHERE application_name='Tracker-Rehearsal-8083' GROUP BY datname) TO 'E:/trackerdb/rehearsal/running-database-check.csv' WITH CSV HEADER
\copy (SELECT count(*) AS enabled_device_protocols FROM public.tc_protocols WHERE transport <> 'DISABLED') TO 'E:/trackerdb/rehearsal/running-protocol-check.csv' WITH CSV HEADER
