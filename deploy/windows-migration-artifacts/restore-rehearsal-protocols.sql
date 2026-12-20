BEGIN;
DELETE FROM public.tc_protocols;
\copy public.tc_protocols ("id","protocol","port","transport") FROM 'E:/trackerdb/rehearsal/staging/tc_protocols.csv' WITH CSV HEADER
COMMIT;
