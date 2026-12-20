\copy (SELECT id,protocol,port,transport FROM public.tc_protocols ORDER BY id) TO 'E:/trackerdb/rehearsal/protocols-before-running.csv' WITH CSV HEADER
BEGIN;
DO $$ BEGIN IF current_database()<>'tracker_rehearsal_20261121' THEN RAISE EXCEPTION 'Wrong database'; END IF; END $$;
UPDATE public.tc_protocols SET transport='DISABLED';
COMMIT;
