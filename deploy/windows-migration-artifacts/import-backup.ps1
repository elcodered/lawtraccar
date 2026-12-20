. 'E:\trackerdb\rehearsal\migration-functions.ps1'
$root = 'E:/trackerdb/rehearsal'
$space = Get-Content -LiteralPath "$root/space-estimate.json" -Raw | ConvertFrom-Json
if (-not $space.DestinationSpaceCheck -or (Get-PSDrive C).Free -lt $space.DestinationRequiredBytes) { throw 'Destination space gate did not pass.' }
if ((Get-PSDrive E).Free -lt 50GB) { throw 'Insufficient staging space.' }
if (Test-Path -LiteralPath "$root/import-complete.json") { throw 'Import is already complete; refusing to run again.' }
$priorResults = @()
if (Test-Path -LiteralPath "$root/import-results.csv") { $priorResults = @(Import-Csv -LiteralPath "$root/import-results.csv") }
$started = if (Test-Path -LiteralPath "$root/import-started.txt") { [datetime](Get-Content -LiteralPath "$root/import-started.txt") } elseif ($priorResults.Count -gt 0) { (Get-Item -LiteralPath "$root/import-order.txt").CreationTime } else { Get-Date }
$started.ToString('o') | Set-Content -LiteralPath "$root/import-started.txt"
$columns = Import-Csv -LiteralPath "$root/h2-columns.csv"
$counts = @(Import-Csv -LiteralPath "$root/h2-table-counts.csv" | Where-Object TABLE_NAME -like 'TC_*')
$foreignKeys = Import-Csv -LiteralPath "$root/pg-foreign-keys.csv"
$pending = @($counts.TABLE_NAME | ForEach-Object { $_.ToLowerInvariant() })
$ordered = [System.Collections.Generic.List[string]]::new()
while ($pending.Count -gt 0) {
    $ready = @($pending | Where-Object {
        $table = $_
        @($foreignKeys | Where-Object { $_.child -eq $table -and $_.parent -ne $table -and $_.parent -in $pending }).Count -eq 0
    } | Sort-Object)
    if ($ready.Count -eq 0) { throw 'Foreign-key dependency cycle detected; import stopped.' }
    foreach ($table in $ready) { $ordered.Add($table) }
    $pending = @($pending | Where-Object { $_ -notin $ready })
}
$ordered | Set-Content -LiteralPath "$root/import-order.txt"
# Refuse to overwrite any user data. Only the known Liquibase seed is expected.
$checks = foreach ($table in $ordered) { "SELECT '$table' AS table_name, count(*) AS row_count FROM public.$table" }
@"
\copy ($($checks -join ' UNION ALL ')) TO '$root/target-before-import.csv' WITH CSV HEADER
"@ | Set-Content -LiteralPath "$root/check-empty.sql" -Encoding utf8
Invoke-RehearsalSql "$root/check-empty.sql" "$root/check-empty.log"
foreach ($row in (Import-Csv -LiteralPath "$root/target-before-import.csv")) {
    $prior = $priorResults | Where-Object Table -eq $row.table_name
    $expected = if ($prior) { [long]$prior.Rows } elseif ($row.table_name -eq 'tc_servers' -and $priorResults.Count -eq 0) { 1 } else { 0 }
    if ([long]$row.row_count -ne $expected) { throw "Unexpected existing destination rows in $($row.table_name); import stopped." }
}
# Seed replacement is restricted to the isolated rehearsal database.
"BEGIN; DO `$`$ BEGIN IF current_database() <> 'tracker_rehearsal_20261121' THEN RAISE EXCEPTION 'Wrong destination'; END IF; END `$`$; DELETE FROM public.tc_servers; COMMIT;" | Set-Content -LiteralPath "$root/replace-seed.sql" -Encoding utf8
if ($priorResults.Count -eq 0) { Invoke-RehearsalSql "$root/replace-seed.sql" "$root/replace-seed.log" }
$results = [System.Collections.Generic.List[object]]::new()
foreach ($prior in $priorResults) { $results.Add($prior) }
foreach ($table in $ordered) {
    if ($priorResults.Table -contains $table) { Write-Output "Keeping previously validated $table"; continue }
    if ((Get-PSDrive C).Free -lt 25GB -or (Get-PSDrive E).Free -lt 30GB) { throw 'Free-space reserve reached; import stopped.' }
    $sourceName = $table.ToUpperInvariant()
    $expected = $counts | Where-Object TABLE_NAME -eq $sourceName
    $tableStart = Get-Date
    Write-Output "Exporting $table ($($expected.ROW_COUNT) rows)"
    $csv = "$root/staging/$table.csv"
    Export-H2Table $sourceName $csv
    $columnList = Get-TargetColumnList $sourceName
    $numericId = @($columns | Where-Object { $_.TABLE_NAME -eq $sourceName -and $_.COLUMN_NAME -eq 'ID' -and $_.DATA_TYPE -in @('INTEGER','BIGINT','SMALLINT','NUMERIC') }).Count -gt 0
    $range = if ($numericId) { 'min(id) AS min_id,max(id) AS max_id' } else { 'NULL::bigint AS min_id,NULL::bigint AS max_id' }
    $sqlFile = "$root/import-$table.sql"
    @"
BEGIN;
SET LOCAL statement_timeout=0;
\copy public.$table ($columnList) FROM '$csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT '$table' AS table_name,count(*) AS row_count,$range FROM public.$table) TO '$root/validate-$table.csv' WITH CSV HEADER
COMMIT;
"@ | Set-Content -LiteralPath $sqlFile -Encoding utf8
    $credential = Import-Clixml -LiteralPath "$root/rehearsal-credential.xml"
    $previousPassword = $env:PGPASSWORD
    try {
        $env:PGPASSWORD = $credential.GetNetworkCredential().Password
        Write-Output "Importing $table"
        $process = Start-Process -FilePath $script:Psql -ArgumentList @('-X','-w','-h','localhost','-p','5432','-U','tracker_rehearsal','-d','tracker_rehearsal_20261121','-v','ON_ERROR_STOP=1','-f',$sqlFile) -WindowStyle Hidden -RedirectStandardOutput "$root/import-$table.log" -RedirectStandardError "$root/import-$table.error.log" -PassThru
        $null = $process.Handle
        while (-not $process.WaitForExit(2000)) {
            if ((Get-PSDrive C).Free -lt 25GB) {
                $process.Kill()
                $process.WaitForExit()
                throw 'Destination reached 25 GiB free-space reserve. Current table transaction was cancelled.'
            }
        }
        $process.Refresh()
        if ($process.ExitCode -ne 0) { throw "Import failed for $table. See local import-$table.error.log; no record data is printed." }
    } finally { $env:PGPASSWORD = $previousPassword }
    $actual = Import-Csv -LiteralPath "$root/validate-$table.csv"
    if ([long]$actual.row_count -ne [long]$expected.ROW_COUNT -or $actual.min_id -ne $expected.MIN_ID -or $actual.max_id -ne $expected.MAX_ID) { throw "Aggregate validation differs for $table" }
    $results.Add([pscustomobject]@{
        Table = $table; Rows = [long]$actual.row_count; MinId = $actual.min_id; MaxId = $actual.max_id
        CsvBytes = (Get-Item -LiteralPath $csv).Length; Seconds = [math]::Round(((Get-Date)-$tableStart).TotalSeconds,2)
        DestinationFreeBytes = (Get-PSDrive C).Free; StagingFreeBytes = (Get-PSDrive E).Free
    })
    $results | Export-Csv -LiteralPath "$root/import-results.csv" -NoTypeInformation
    Write-Output "Validated ${table}: $($actual.row_count) rows"
}
[pscustomobject]@{ Started=$started.ToString('o'); Finished=(Get-Date).ToString('o'); Seconds=((Get-Date)-$started).TotalSeconds; Tables=$results.Count } | ConvertTo-Json | Set-Content -LiteralPath "$root/import-complete.json"
Write-Output 'Application table import complete. Liquibase history was retained from the PostgreSQL schema build.'
