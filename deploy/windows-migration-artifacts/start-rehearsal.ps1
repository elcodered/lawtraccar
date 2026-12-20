. 'E:\trackerdb\rehearsal\migration-functions.ps1'
$root='E:/trackerdb/rehearsal'
$runtime="$root/runtime"
$probe=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,8083)
try { $probe.Start() } finally { $probe.Stop() }
[xml]$configuration=Get-Content -LiteralPath "$runtime/rehearsal.xml" -Raw
$required=@{
    'database.url'='jdbc:postgresql://localhost:5432/tracker_rehearsal_20261121'
    'database.user'='tracker_rehearsal'
    'web.address'='127.0.0.1'; 'web.port'='8083'
    'protocols.enable'='__rehearsal_none__'; 'protocols.defaultTransport'='DISABLED'
    'notificator.types'='web'; 'forward.enable'='false'
    'geocoder.enable'='false'; 'geolocation.enable'='false'; 'server.statistics'=''
    'notification.expiration.user'='false'; 'notification.expiration.device'='false'
}
foreach ($key in $required.Keys) {
    $entry=@($configuration.properties.entry | Where-Object key -eq $key)
    if ($entry.Count -ne 1 -or $entry[0].InnerText -cne $required[$key]) { throw "Unexpected rehearsal configuration: $key" }
}
@"
\copy (SELECT id,protocol,port,transport FROM public.tc_protocols ORDER BY id) TO '$root/protocols-before-running.csv' WITH CSV HEADER
BEGIN;
DO `$`$ BEGIN IF current_database()<>'tracker_rehearsal_20261121' THEN RAISE EXCEPTION 'Wrong database'; END IF; END `$`$;
UPDATE public.tc_protocols SET transport='DISABLED';
COMMIT;
"@ | Set-Content -LiteralPath "$root/prepare-running.sql" -Encoding utf8
Invoke-RehearsalSql "$root/prepare-running.sql" "$root/prepare-running.log"
$overrides=@{
    CONFIG_USE_ENVIRONMENT_VARIABLES='true'
    DATABASE_DRIVER='org.postgresql.Driver'
    DATABASE_URL='jdbc:postgresql://localhost:5432/tracker_rehearsal_20261121?ApplicationName=Tracker-Rehearsal-8083'
    DATABASE_USER='tracker_rehearsal'
    DATABASE_PASSWORD=(Import-Clixml -LiteralPath "$root/rehearsal-credential.xml").GetNetworkCredential().Password
    WEB_ADDRESS='127.0.0.1'; WEB_PORT='8083'; WEB_SERVICE_ACCOUNT_TOKEN=$null
    PROTOCOLS_ENABLE='__rehearsal_none__'; PROTOCOLS_DEFAULT_TRANSPORT='DISABLED'
    NOTIFICATOR_TYPES='web'; FORWARD_ENABLE='false'; GEOCODER_ENABLE='false'
    GEOLOCATION_ENABLE='false'; SERVER_STATISTICS=''
    NOTIFICATION_EXPIRATION_USER='false'; NOTIFICATION_EXPIRATION_DEVICE='false'
}
$previous=@{}
$process=$null
$started=$false
try {
    foreach ($key in $overrides.Keys) {
        $previous[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
        [Environment]::SetEnvironmentVariable($key,$overrides[$key],'Process')
    }
    $process=Start-Process -FilePath $script:Java -ArgumentList @('-Xmx1g','-Duser.timezone=UTC','-jar','tracker-server.jar','rehearsal.xml') -WorkingDirectory $runtime -WindowStyle Hidden -RedirectStandardOutput "$runtime/running-stdout.log" -RedirectStandardError "$runtime/running-stderr.log" -PassThru
    $null=$process.Handle
    $deadline=(Get-Date).AddSeconds(60)
    $ready=$false
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) { throw 'Tracker exited during startup; inspect local runtime logs.' }
        try { $response=Invoke-WebRequest -Uri 'http://127.0.0.1:8083/api/server' -TimeoutSec 2; if ($response.StatusCode -eq 200) { $ready=$true; break } } catch { }
        Start-Sleep -Milliseconds 500
    }
    if (!$ready) { throw 'Tracker readiness check failed.' }
    $tcp=@(Get-NetTCPConnection -State Listen -OwningProcess $process.Id -ErrorAction SilentlyContinue)
    $udp=@(Get-NetUDPEndpoint -OwningProcess $process.Id -ErrorAction SilentlyContinue)
    if ($tcp.Count -ne 1 -or $tcp[0].LocalAddress -ne '127.0.0.1' -or $tcp[0].LocalPort -ne 8083 -or $udp.Count -ne 0) { throw 'Unexpected tracker listeners detected.' }
    @"
\copy (SELECT datname,count(*) AS connections FROM pg_stat_activity WHERE application_name='Tracker-Rehearsal-8083' GROUP BY datname) TO '$root/running-database-check.csv' WITH CSV HEADER
\copy (SELECT count(*) AS enabled_device_protocols FROM public.tc_protocols WHERE transport <> 'DISABLED') TO '$root/running-protocol-check.csv' WITH CSV HEADER
"@ | Set-Content -LiteralPath "$root/verify-running.sql" -Encoding utf8
    Invoke-RehearsalSql "$root/verify-running.sql" "$root/verify-running.log"
    $databases=@(Import-Csv -LiteralPath "$root/running-database-check.csv")
    if ($databases.Count -ne 1 -or $databases[0].datname -ne 'tracker_rehearsal_20261121' -or [int]$databases[0].connections -lt 1) { throw 'Rehearsal database connection verification failed.' }
    if ([int](Import-Csv -LiteralPath "$root/running-protocol-check.csv").enabled_device_protocols -ne 0) { throw 'Device protocols are still enabled.' }
    [pscustomobject]@{ProcessId=$process.Id;ProcessStarted=$process.StartTime.ToString('o');Url='http://127.0.0.1:8083';Database='tracker_rehearsal_20261121';DeviceListeners=0;ExternalNotifications='disabled; web only';Status='running'} | ConvertTo-Json | Tee-Object -FilePath "$root/running-state.json"
    $started=$true
} finally {
    foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key,$previous[$key],'Process') }
    if (!$started) {
        if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
        @"
BEGIN;
DELETE FROM public.tc_protocols;
\copy public.tc_protocols (id,protocol,port,transport) FROM '$root/protocols-before-running.csv' WITH CSV HEADER
COMMIT;
"@ | Set-Content -LiteralPath "$root/restore-failed-start.sql" -Encoding utf8
        Invoke-RehearsalSql "$root/restore-failed-start.sql" "$root/restore-failed-start.log"
    }
}
