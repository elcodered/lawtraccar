. 'E:\trackerdb\rehearsal\migration-functions.ps1'
$root = 'E:/trackerdb/rehearsal'
$runtime = "$root/runtime"
if (!(Test-Path -LiteralPath "$root/validation-summary.json")) { throw 'Validate the import before testing the tracker.' }
$probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,8083)
try { $probe.Start() } finally { $probe.Stop() }
$entries = [ordered]@{
    'database.driver'='org.postgresql.Driver'
    'database.url'='jdbc:postgresql://localhost:5432/tracker_rehearsal_20261121'
    'database.user'='tracker_rehearsal'
    'database.changelog'='../schema/changelog-master.xml'
    'database.maxPoolSize'='3'
    'web.address'='127.0.0.1'
    'web.port'='8083'
    'web.path'='./web'
    'web.console'='false'
    'web.showStackTraces'='false'
    'protocols.enable'='__rehearsal_none__'
    'protocols.defaultTransport'='DISABLED'
    'notificator.types'='web'
    'notification.expiration.user'='false'
    'notification.expiration.device'='false'
    'server.statistics'=''
    'geocoder.enable'='false'
    'geolocation.enable'='false'
    'forward.enable'='false'
    'logger.file'='./tracker-rehearsal.log'
}
$protocolRows = @(Import-Csv -LiteralPath "$root/staging/tc_protocols.csv")
foreach ($row in $protocolRows) {
    if ($row.protocol -notmatch '^[a-zA-Z0-9_-]+$') { throw 'Unexpected protocol identifier' }
    $entries["$($row.protocol).address"]='127.0.0.1'
}
$xml = @('<?xml version="1.0" encoding="UTF-8"?>','<!DOCTYPE properties SYSTEM "http://java.sun.com/dtd/properties.dtd">','<properties>')
foreach ($entry in $entries.GetEnumerator()) { $xml += "  <entry key='$($entry.Key)'>$([System.Security.SecurityElement]::Escape($entry.Value))</entry>" }
$xml += '</properties>'
$xml | Set-Content -LiteralPath "$runtime/rehearsal.xml" -Encoding utf8
New-Item -ItemType Directory -Path "$runtime/web" -Force | Out-Null
'UPDATE public.tc_protocols SET transport=''DISABLED'';' | Set-Content -LiteralPath "$root/disable-rehearsal-protocols.sql" -Encoding utf8
$protocolColumns = Get-TargetColumnList 'TC_PROTOCOLS'
@"
BEGIN;
DELETE FROM public.tc_protocols;
\copy public.tc_protocols ($protocolColumns) FROM '$root/staging/tc_protocols.csv' WITH CSV HEADER
COMMIT;
"@ | Set-Content -LiteralPath "$root/restore-rehearsal-protocols.sql" -Encoding utf8
$variables = @('CONFIG_USE_ENVIRONMENT_VARIABLES','DATABASE_PASSWORD','DATABASE_URL','DATABASE_USER','DATABASE_DRIVER','WEB_SERVICE_ACCOUNT_TOKEN')
$previous = @{}
foreach ($name in $variables) { $previous[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
$process = $null
try {
    Invoke-RehearsalSql "$root/disable-rehearsal-protocols.sql" "$root/disable-rehearsal-protocols.log"
    $credential = Import-Clixml -LiteralPath "$root/rehearsal-credential.xml"
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = [byte[]]::new(32)
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $token = [Convert]::ToBase64String($bytes)
    $env:CONFIG_USE_ENVIRONMENT_VARIABLES='true'
    $env:DATABASE_PASSWORD=$credential.GetNetworkCredential().Password
    $env:DATABASE_URL='jdbc:postgresql://localhost:5432/tracker_rehearsal_20261121'
    $env:DATABASE_USER='tracker_rehearsal'
    $env:DATABASE_DRIVER='org.postgresql.Driver'
    $env:WEB_SERVICE_ACCOUNT_TOKEN=$token
    $process = Start-Process -FilePath $script:Java -ArgumentList @('-Xmx1g','-Duser.timezone=UTC','-jar','tracker-server.jar','rehearsal.xml') -WorkingDirectory $runtime -WindowStyle Hidden -RedirectStandardOutput "$runtime/stdout.log" -RedirectStandardError "$runtime/stderr.log" -PassThru
    $null = $process.Handle
    $headers = @{Authorization="Bearer $token"}
    $ready = $false
    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) { throw 'Tracker startup failed. Inspect local runtime logs.' }
        try {
            $response = Invoke-WebRequest -Uri 'http://127.0.0.1:8083/api/server' -TimeoutSec 3
            if ($response.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
        Start-Sleep -Milliseconds 1000
    }
    if (!$ready) { throw 'Tracker did not become ready within 90 seconds. Inspect local runtime logs.' }
    $listeners = @(Get-NetTCPConnection -State Listen -OwningProcess $process.Id -ErrorAction SilentlyContinue)
    if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or $listeners[0].LocalPort -ne 8083) { throw 'Unexpected tracker listener; stopping the test.' }
    $checks = [System.Collections.Generic.List[object]]::new()
    foreach ($test in @(@('devices',81),@('groups',6),@('geofences',4),@('users',6),@('route-authorizations',0))) {
        $response = Invoke-RestMethod -Uri "http://127.0.0.1:8083/api/$($test[0])?all=true" -Headers $headers -TimeoutSec 15
        $count = @($response).Count
        if ($count -ne [int]$test[1]) { throw "Tracker API count differs for $($test[0]): expected $($test[1]), received $count" }
        $checks.Add([pscustomobject]@{Endpoint=$test[0];Rows=$count;Status='passed'})
    }
    $samplePosition = @(Invoke-RestMethod -Uri 'http://127.0.0.1:8083/api/positions?id=1' -Headers $headers -TimeoutSec 15)
    if ($samplePosition.Count -ne 1 -or $samplePosition[0].id -ne 1) { throw 'Historical position API check failed.' }
    $checks.Add([pscustomobject]@{Endpoint='positions?id=1';Rows=1;Status='passed'})
    $checks | Export-Csv -LiteralPath "$root/tracker-smoke-results.csv" -NoTypeInformation
    [pscustomobject]@{Status='passed';Database='tracker_rehearsal_20261121';WebListener='127.0.0.1:8083';DeviceListeners=0;Frontend='API smoke test only; web UI assets were not downloaded';StoppedAfterTest=$true} | ConvertTo-Json | Set-Content -LiteralPath "$root/tracker-smoke-summary.json"
    'Tracker startup and authenticated API smoke checks passed. Only aggregate counts were reported.'
} finally {
    if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
    foreach ($name in $variables) { [Environment]::SetEnvironmentVariable($name,$previous[$name],'Process') }
    $token=$null
    Invoke-RehearsalSql "$root/restore-rehearsal-protocols.sql" "$root/restore-rehearsal-protocols.log"
}
