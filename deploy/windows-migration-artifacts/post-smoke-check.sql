\copy (SELECT id,protocol,port,transport FROM public.tc_protocols ORDER BY id) TO 'E:/trackerdb/rehearsal/staging/tc_protocols-post-smoke.csv' WITH CSV HEADER
\copy (SELECT pg_database_size(current_database()) AS database_bytes,(SELECT count(*) FROM public.tc_statistics) AS statistics_rows) TO 'E:/trackerdb/rehearsal/post-smoke-metrics.csv' WITH CSV HEADER
