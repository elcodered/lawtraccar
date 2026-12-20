CREATE TEMP TABLE rehearsal_source_identity (table_name text,column_name text,identity_base bigint,identity_start bigint,identity_increment bigint);
\copy rehearsal_source_identity FROM 'E:/trackerdb/rehearsal/h2-identity-counters.csv' WITH CSV HEADER
DO $$
DECLARE item record; maximum_id bigint; source_next bigint; next_id bigint;
BEGIN
  IF current_database() <> 'tracker_rehearsal_20261121' THEN RAISE EXCEPTION 'Wrong destination'; END IF;
  FOR item IN
    SELECT table_schema,table_name,column_name,
           pg_get_serial_sequence(format('%I.%I',table_schema,table_name),column_name) AS sequence_name
    FROM information_schema.columns
    WHERE table_schema='public' AND is_identity='YES'
  LOOP
    EXECUTE format('SELECT max(%I) FROM %I.%I',item.column_name,item.table_schema,item.table_name) INTO maximum_id;
    SELECT identity_base INTO source_next FROM rehearsal_source_identity
      WHERE lower(table_name)=item.table_name AND lower(column_name)=item.column_name;
    next_id := GREATEST(COALESCE(maximum_id+1,1),COALESCE(source_next,1));
    PERFORM setval(item.sequence_name::regclass,next_id,false);
  END LOOP;
END $$;
ANALYZE;
