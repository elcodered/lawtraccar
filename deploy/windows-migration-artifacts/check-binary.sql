\copy (SELECT id,publickey,privatekey FROM public.tc_keystore ORDER BY id) TO 'E:/trackerdb/rehearsal/staging/tc_keystore-roundtrip.csv' WITH CSV HEADER
