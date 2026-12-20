$ErrorActionPreference = 'Stop'
$script:RehearsalRoot = 'E:\trackerdb\rehearsal'
$script:Java = 'C:\Users\John\AppData\Local\DBeaver\jre\bin\java.exe'
$script:Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$script:SourceColumns = Import-Csv -LiteralPath "$script:RehearsalRoot\h2-columns.csv"
$script:SourceBase = if (Test-Path -LiteralPath "$script:RehearsalRoot\source-working-path.txt") { (Get-Content -LiteralPath "$script:RehearsalRoot\source-working-path.txt" -Raw).Trim() } else { 'E:/trackerdb/database-20261121' }

function Invoke-RehearsalSql([string]$SqlFile, [string]$LogFile) {
    $credential = Import-Clixml -LiteralPath "$script:RehearsalRoot\rehearsal-credential.xml"
    $previousPassword = $env:PGPASSWORD
    try {
        $env:PGPASSWORD = $credential.GetNetworkCredential().Password
        & $script:Psql -X -w -h localhost -p 5432 -U tracker_rehearsal -d tracker_rehearsal_20261121 -v ON_ERROR_STOP=1 -f $SqlFile *> $LogFile
        if ($LASTEXITCODE -ne 0) { throw "PostgreSQL operation failed. Detailed local log: $LogFile" }
    } finally { $env:PGPASSWORD = $previousPassword }
}

function Get-SourceProjection([string]$Table) {
    if ($Table -notmatch '^TC_[A-Z_]+$') { throw 'Unexpected application table name' }
    $columns = @($script:SourceColumns | Where-Object TABLE_NAME -eq $Table | Sort-Object { [int]$_.ORDINAL_POSITION })
    if ($columns.Count -eq 0) { throw 'No source columns found' }
    $expressions = foreach ($column in $columns) {
        if ($column.COLUMN_NAME -notmatch '^[A-Z_]+$') { throw 'Unexpected column name' }
        $quoted = '"' + $column.COLUMN_NAME + '"'
        $alias = '"' + $column.COLUMN_NAME.ToLowerInvariant() + '"'
        if ($column.DATA_TYPE -eq 'BINARY LARGE OBJECT') {
            "CASE WHEN $quoted IS NULL THEN NULL ELSE '\x' || RAWTOHEX(CAST($quoted AS BINARY VARYING)) END AS $alias"
        } else { "$quoted AS $alias" }
    }
    return ($expressions -join ',')
}

function Get-TargetColumnList([string]$Table) {
    return (($script:SourceColumns | Where-Object TABLE_NAME -eq $Table | Sort-Object { [int]$_.ORDINAL_POSITION } | ForEach-Object { '"' + $_.COLUMN_NAME.ToLowerInvariant() + '"' }) -join ',')
}

function Export-H2Table([string]$Table, [string]$Path, [string]$Tail = '') {
    $projection = Get-SourceProjection $Table
    $query = "SELECT $projection FROM PUBLIC.$Table $Tail"
    $escapedQuery = $query.Replace("'", "''")
    $sqlPath = $Path.Replace('\', '/').Replace("'", "''")
    $exportSql = "CALL CSVWRITE('$sqlPath', '$escapedQuery', 'charset=UTF-8');"
    $log = "$Path.export.log"
    & $script:Java -Xmx1g -cp E:\trackerdb\h2-2.5.252.jar org.h2.tools.Shell -url "jdbc:h2:file:$script:SourceBase;IFEXISTS=TRUE;ACCESS_MODE_DATA=r;LAZY_QUERY_EXECUTION=1" -user sa -password '' -sql $exportSql *> $log
    if ($LASTEXITCODE -ne 0 -or (Select-String -LiteralPath $log -Pattern 'Error:|Exception' -Quiet) -or !(Test-Path -LiteralPath $Path)) {
        throw "H2 export failed. Detailed local log: $log"
    }
}
