. 'E:\trackerdb\rehearsal\migration-functions.ps1'
$root='E:/trackerdb/rehearsal'
$source=Import-Csv -LiteralPath "$root/h2-identity-counters.csv"
$counts=Import-Csv -LiteralPath "$root/h2-table-counts.csv"
$parts=foreach ($sequence in (Import-Csv -LiteralPath "$root/identity-sequences.csv")) {
    if ($sequence.sequence_name -notmatch '^public\.tc_[a-z_]+$') { throw 'Unexpected sequence identifier' }
    $sourceCounter=$source | Where-Object { $_.TABLE_NAME.ToLowerInvariant() -eq $sequence.table_name -and $_.COLUMN_NAME.ToLowerInvariant() -eq $sequence.column_name }
    $sourceTable=$counts | Where-Object { $_.TABLE_NAME.ToLowerInvariant() -eq $sequence.table_name }
    $expected=[math]::Max(1,[math]::Max([long]$sourceCounter.IDENTITY_BASE,([long]$sourceTable.MAX_ID+1)))
    "SELECT '$($sequence.table_name)' AS table_name,$expected AS expected_next_id,last_value AS actual_next_id,is_called FROM $($sequence.sequence_name)"
}
"\copy ($($parts -join ' UNION ALL ')) TO '$root/sequence-validation.csv' WITH CSV HEADER" | Set-Content -LiteralPath "$root/check-sequences.sql" -Encoding utf8
Invoke-RehearsalSql "$root/check-sequences.sql" "$root/check-sequences.log"
$rows=@(Import-Csv -LiteralPath "$root/sequence-validation.csv")
foreach ($row in $rows) { if ($row.expected_next_id -ne $row.actual_next_id -or $row.is_called -ne 'f') { throw "Sequence differs for $($row.table_name)" } }
"Verified $($rows.Count) identity sequences without consuming IDs."
