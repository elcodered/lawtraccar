. 'E:\trackerdb\rehearsal\migration-functions.ps1'
$root = 'E:/trackerdb/rehearsal'
New-Item -ItemType Directory -Path "$root/staging" -Force | Out-Null
Export-H2Table 'TC_GROUPS' "$root/staging/tc_groups-trial.csv" 'ORDER BY ID'
$groupColumns = Get-TargetColumnList 'TC_GROUPS'
@"
BEGIN;
\copy public.tc_groups ($groupColumns) FROM '$root/staging/tc_groups-trial.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT $groupColumns FROM public.tc_groups ORDER BY id) TO '$root/staging/tc_groups-roundtrip.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
ROLLBACK;
"@ | Set-Content -LiteralPath "$root/test-groups.sql" -Encoding utf8
Invoke-RehearsalSql "$root/test-groups.sql" "$root/test-groups.log"
$sourceGroups = @(Import-Csv -LiteralPath "$root/staging/tc_groups-trial.csv")
$targetGroups = @(Import-Csv -LiteralPath "$root/staging/tc_groups-roundtrip.csv")
if ($sourceGroups.Count -ne 6 -or $targetGroups.Count -ne 6) { throw 'Unexpected groups trial row count' }
$properties = @($sourceGroups[0].PSObject.Properties.Name)
if (Compare-Object $sourceGroups $targetGroups -Property $properties) { throw 'Groups roundtrip differs' }
'Groups trial: six rows match every exported column after PostgreSQL roundtrip; rolled back.'
$positions = Import-Csv -LiteralPath "$root/h2-table-counts.csv" | Where-Object TABLE_NAME -eq 'TC_POSITIONS'
$firstEnd = [long]$positions.MIN_ID + 9999
$lastStart = [long]$positions.MAX_ID - 9999
$projection = Get-SourceProjection 'TC_POSITIONS'
Export-H2Table 'TC_POSITIONS' "$root/staging/positions-sample.csv" "WHERE ID <= $firstEnd UNION ALL SELECT $projection FROM PUBLIC.TC_POSITIONS WHERE ID >= $lastStart"
$positionColumns = Get-TargetColumnList 'TC_POSITIONS'
@"
BEGIN;
CREATE TEMP TABLE rehearsal_positions_sample (LIKE public.tc_positions INCLUDING ALL);
\copy rehearsal_positions_sample ($positionColumns) FROM '$root/staging/positions-sample.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy (SELECT count(*) AS sample_rows, pg_total_relation_size('rehearsal_positions_sample') AS sample_pg_bytes, count(*) FILTER (WHERE fixtime IS NULL) AS null_fixtime, min(id) AS min_id, max(id) AS max_id FROM rehearsal_positions_sample) TO '$root/position-sample-size.csv' WITH CSV HEADER
ROLLBACK;
"@ | Set-Content -LiteralPath "$root/test-positions.sql" -Encoding utf8
Invoke-RehearsalSql "$root/test-positions.sql" "$root/test-positions.log"
$sample = Import-Csv -LiteralPath "$root/position-sample-size.csv"
$positions = Import-Csv -LiteralPath "$root/h2-table-counts.csv" | Where-Object TABLE_NAME -eq 'TC_POSITIONS'
$estimatedPositionBytes = [double]$sample.sample_pg_bytes / [double]$sample.sample_rows * [double]$positions.ROW_COUNT
$requiredDestinationBytes = [math]::Ceiling(3 * $estimatedPositionBytes + 20GB)
$free = (Get-PSDrive -Name C).Free
$result = [pscustomobject]@{
    SampleRows = [long]$sample.sample_rows
    SamplePgBytes = [long]$sample.sample_pg_bytes
    SampleCsvBytes = (Get-Item -LiteralPath "$root/staging/positions-sample.csv").Length
    EstimatedPositionsPgBytes = [long]$estimatedPositionBytes
    DestinationRequiredBytes = [long]$requiredDestinationBytes
    DestinationFreeBytes = [long]$free
    DestinationSpaceCheck = ($free -gt $requiredDestinationBytes)
    DestinationReserveBytes = 25GB
    Method = 'Indexed PostgreSQL sample of first and last 10,000 position ID ranges; require 3x extrapolated position size plus 20 GiB; monitor 25 GiB free-space floor.'
}
$result | ConvertTo-Json | Set-Content -LiteralPath "$root/space-estimate.json"
$result | ConvertTo-Json
if (-not $result.DestinationSpaceCheck) { throw 'Insufficient destination space: full import must not run.' }
