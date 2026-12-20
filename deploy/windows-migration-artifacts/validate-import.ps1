. 'E:\trackerdb\rehearsal\migration-functions.ps1'
$root = 'E:/trackerdb/rehearsal'
if (!(Test-Path -LiteralPath "$root/import-complete.json")) { throw 'Full import has not completed.' }
$results = @(Import-Csv -LiteralPath "$root/import-results.csv")
if ($results.Count -ne 50) { throw 'Expected 50 migrated application tables.' }
$sequenceSql = @'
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
DO $$ DECLARE item record; BEGIN
  FOR item IN SELECT schemaname,tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('ANALYZE %I.%I',item.schemaname,item.tablename);
  END LOOP;
END $$;
'@
$sequenceSql | Set-Content -LiteralPath "$root/repair-sequences.sql" -Encoding utf8
Invoke-RehearsalSql "$root/repair-sequences.sql" "$root/repair-sequences.log"
$checks = foreach ($row in $results) {
    $table = $row.Table
    if ($table -notmatch '^tc_[a-z_]+$') { throw 'Unexpected table identifier' }
    $numericId = @($script:SourceColumns | Where-Object { $_.TABLE_NAME -eq $table.ToUpperInvariant() -and $_.COLUMN_NAME -eq 'ID' -and $_.DATA_TYPE -in @('INTEGER','BIGINT','SMALLINT','NUMERIC') }).Count -gt 0
    $range = if ($numericId) { 'min(id) AS min_id,max(id) AS max_id' } else { 'NULL::bigint AS min_id,NULL::bigint AS max_id' }
    "SELECT '$table' AS table_name,count(*) AS row_count,$range FROM public.$table"
}
@"
\copy ($($checks -join ' UNION ALL ')) TO '$root/pg-final-counts.csv' WITH CSV HEADER
\copy (SELECT count(*) AS invalid_foreign_keys FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace AND NOT convalidated) TO '$root/foreign-key-validation.csv' WITH CSV HEADER
\copy (SELECT count(*) AS rows FROM public.tc_route_authorizations) TO '$root/route-authorization-count.csv' WITH CSV HEADER
\copy (SELECT pg_database_size(current_database()) AS database_bytes,pg_size_pretty(pg_database_size(current_database())) AS database_size) TO '$root/pg-final-size.csv' WITH CSV HEADER
\copy (SELECT table_schema,table_name,column_name,pg_get_serial_sequence(format('%I.%I',table_schema,table_name),column_name) AS sequence_name FROM information_schema.columns WHERE table_schema='public' AND is_identity='YES' ORDER BY table_name) TO '$root/identity-sequences.csv' WITH CSV HEADER
"@ | Set-Content -LiteralPath "$root/final-counts.sql" -Encoding utf8
Invoke-RehearsalSql "$root/final-counts.sql" "$root/final-counts.log"
$finalCounts = Import-Csv -LiteralPath "$root/pg-final-counts.csv"
foreach ($source in (Import-Csv -LiteralPath "$root/h2-table-counts.csv" | Where-Object TABLE_NAME -like 'TC_*')) {
    $target = $finalCounts | Where-Object table_name -eq $source.TABLE_NAME.ToLowerInvariant()
    if (!$target -or $target.row_count -ne $source.ROW_COUNT -or $target.min_id -ne $source.MIN_ID -or $target.max_id -ne $source.MAX_ID) { throw "Final count/range differs for $($source.TABLE_NAME)" }
}
if ([int](Import-Csv -LiteralPath "$root/foreign-key-validation.csv").invalid_foreign_keys -ne 0) { throw 'Unvalidated foreign keys exist' }
$linkTables = @($results | Where-Object { $_.Table -match '^tc_(user|group|device)_' })
$linkSql = foreach ($row in $linkTables) {
    $columnList = Get-TargetColumnList $row.Table.ToUpperInvariant()
    "\copy (SELECT $columnList FROM public.$($row.Table)) TO '$root/staging/$($row.Table)-roundtrip.csv' WITH CSV HEADER"
}
$linkSql | Set-Content -LiteralPath "$root/check-links.sql" -Encoding utf8
Invoke-RehearsalSql "$root/check-links.sql" "$root/check-links.log"
foreach ($row in $linkTables) {
    $sourceRows = @(Import-Csv -LiteralPath "$root/staging/$($row.Table).csv")
    $targetRows = @(Import-Csv -LiteralPath "$root/staging/$($row.Table)-roundtrip.csv")
    if ($sourceRows.Count -ne $targetRows.Count) { throw "Link row count differs for $($row.Table)" }
    if ($sourceRows.Count -gt 0) {
        $sourceCanonical = @($sourceRows | ForEach-Object { $_ | ConvertTo-Json -Compress } | Sort-Object)
        $targetCanonical = @($targetRows | ForEach-Object { $_ | ConvertTo-Json -Compress } | Sort-Object)
        if (@(Compare-Object $sourceCanonical $targetCanonical).Count -gt 0) { throw "Link values differ for $($row.Table)" }
    }
}
# Confirm that the binary-to-hex conversion preserved both key fields, without printing keys.
"\copy (SELECT id,publickey,privatekey FROM public.tc_keystore ORDER BY id) TO '$root/staging/tc_keystore-roundtrip.csv' WITH CSV HEADER" | Set-Content -LiteralPath "$root/check-binary.sql" -Encoding utf8
Invoke-RehearsalSql "$root/check-binary.sql" "$root/check-binary.log"
$sourceKeys = @(Import-Csv -LiteralPath "$root/staging/tc_keystore.csv")
$targetKeys = @(Import-Csv -LiteralPath "$root/staging/tc_keystore-roundtrip.csv")
if ($sourceKeys.Count -ne $targetKeys.Count) { throw 'Binary key count differs' }
for ($i=0; $i -lt $sourceKeys.Count; $i++) {
    foreach ($name in @('id','publickey','privatekey')) {
        if ($sourceKeys[$i].$name.ToLowerInvariant() -ne $targetKeys[$i].$name.ToLowerInvariant()) { throw 'Binary conversion differs' }
    }
}
$backup = Get-Item -LiteralPath E:\trackerdb\database-20261121.mv.db
if ($backup.Length -ne 16498962432 -or $backup.LastWriteTime.ToString('yyyy-MM-ddTHH:mm:ss.fffffff') -ne '2026-12-08T18:31:47.0119511') { throw 'Original backup metadata changed' }
$summary = [pscustomobject]@{
    ValidatedApplicationTables = $results.Count
    ExactLinkTables = $linkTables.Count
    BinaryKeyRoundtrip = 'passed'
    ForeignKeys = 'all enforced and validated'
    SequenceCount = @(Import-Csv -LiteralPath "$root/identity-sequences.csv").Count
    RouteAuthorizations = [long](Import-Csv -LiteralPath "$root/route-authorization-count.csv").rows
    RouteAuthorizationSource = 'table absent in November backup; target table created by application changelog'
    DatabaseBytes = [long](Import-Csv -LiteralPath "$root/pg-final-size.csv").database_bytes
    DatabaseSize = (Import-Csv -LiteralPath "$root/pg-final-size.csv").database_size
    DestinationFreeBytes = (Get-PSDrive C).Free
    StagingFreeBytes = (Get-PSDrive E).Free
    Import = (Get-Content -LiteralPath "$root/import-complete.json" -Raw | ConvertFrom-Json)
    OriginalBackup = 'length and last-write time unchanged; opened read-only'
}
$summary | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath "$root/validation-summary.json"
$summary | ConvertTo-Json -Depth 5
