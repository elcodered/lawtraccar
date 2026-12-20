BEGIN; DO $$ BEGIN IF current_database() <> 'tracker_rehearsal_20261121' THEN RAISE EXCEPTION 'Wrong destination'; END IF; END $$; DELETE FROM public.tc_servers; COMMIT;
