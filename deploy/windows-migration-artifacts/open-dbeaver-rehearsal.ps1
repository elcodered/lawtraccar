$ErrorActionPreference='Stop'
$executable='C:\Users\John\AppData\Local\DBeaver\dbeaver.exe'
$workspace='E:\trackerdb\rehearsal\dbeaver-workspace'
$credential=Import-Clixml -LiteralPath 'E:\trackerdb\rehearsal\rehearsal-credential.xml'
# This connection and its password exist only for the current DBeaver session.
$connection='driver=pg-rehearsal|url=jdbc:postgresql://localhost:5432/tracker_rehearsal_20261121|host=localhost|port=5432|database=tracker_rehearsal_20261121|user=tracker_rehearsal|name=PostgreSQL-Nov21-session|create=true|save=false|savePassword=true|connect=true|prop.ApplicationName=Tracker-Rehearsal-DBeaver|password=' + $credential.GetNetworkCredential().Password
Start-Process -FilePath $executable -WindowStyle Hidden -ArgumentList @('-data',$workspace,'-con',$connection,'-vmargs','-Ddbeaver.drivers.configuration-file=E:/trackerdb/rehearsal/dbeaver-drivers.xml')
$connection=$null
