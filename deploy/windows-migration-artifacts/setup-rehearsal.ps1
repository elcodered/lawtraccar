$ErrorActionPreference = 'Stop'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$credentialFile = 'E:\trackerdb\rehearsal\rehearsal-credential.xml'
if (Test-Path -LiteralPath $credentialFile) { throw 'Rehearsal credential already exists. Setup stopped without changes.' }
$adminPassword = Read-Host 'Local PostgreSQL postgres password (not saved)' -AsSecureString
$previousPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = [System.Net.NetworkCredential]::new('', $adminPassword).Password
    $existing = & $psql -X -w -h localhost -p 5432 -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "SELECT (SELECT count(*) FROM pg_roles WHERE rolname='tracker_rehearsal') + (SELECT count(*) FROM pg_database WHERE datname='tracker_rehearsal_20261121');"
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL authentication or preflight failed.' }
    if (($existing -join '').Trim() -ne '0') { throw 'Rehearsal role or database already exists. Setup stopped without changes.' }
    $randomBytes = [byte[]]::new(32)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($randomBytes) } finally { $rng.Dispose() }
    $rolePassword = [Convert]::ToBase64String($randomBytes)
    @"
CREATE ROLE tracker_rehearsal LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$rolePassword';
CREATE DATABASE tracker_rehearsal_20261121 OWNER tracker_rehearsal;
REVOKE CONNECT ON DATABASE tracker_rehearsal_20261121 FROM PUBLIC;
"@ | & $psql -X -w -h localhost -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Rehearsal setup failed. No existing databases were modified; inspect any newly created rehearsal objects before retrying.' }
    $roleSecurePassword = ConvertTo-SecureString $rolePassword -AsPlainText -Force
    [System.Management.Automation.PSCredential]::new('tracker_rehearsal', $roleSecurePassword) | Export-Clixml -LiteralPath $credentialFile
    Write-Host 'Created isolated database tracker_rehearsal_20261121 and limited role tracker_rehearsal.'
    Write-Host 'Only the rehearsal credential is saved, encrypted for your Windows account.'
} finally {
    $env:PGPASSWORD = $previousPassword
    $rolePassword = $null
    if ($adminPassword) { $adminPassword.Dispose() }
}
