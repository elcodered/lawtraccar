BEGIN;
CREATE TEMP TABLE rehearsal_positions_sample (LIKE public.tc_positions INCLUDING ALL);
\copy rehearsal_positions_sample ("id","protocol","deviceid","servertime","devicetime","fixtime","valid","latitude","longitude","altitude","speed","course","address","attributes","accuracy","network","geofenceids") FROM 'E:/trackerdb/rehearsal/staging/positions-sample.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT count(*) AS sample_rows, pg_total_relation_size('rehearsal_positions_sample') AS sample_pg_bytes, count(*) FILTER (WHERE fixtime IS NULL) AS null_fixtime, min(id) AS min_id, max(id) AS max_id FROM rehearsal_positions_sample) TO 'E:/trackerdb/rehearsal/position-sample-size.csv' WITH CSV HEADER
ROLLBACK;
