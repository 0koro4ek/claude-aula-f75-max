# Запускать программу экранчика при входе в Windows, без окна. Права администратора не нужны.
#   powershell -ExecutionPolicy Bypass -File avtozapusk.ps1          включить и запустить сейчас
#   powershell -ExecutionPolicy Bypass -File avtozapusk.ps1 -Vykl    выключить и остановить
param([switch]$Vykl)
$ErrorActionPreference = 'Stop'; $name = 'Claude AULA ekranchik'
node "$PSScriptRoot\main.cjs" --stop | Out-Null; Start-Sleep 1
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $name; if ($Vykl) { Unregister-ScheduledTask -TaskName $name -Confirm:$false } }
if ($Vykl) { 'автозапуск выключен'; exit }
$me = "$env:USERDOMAIN\$env:USERNAME"
$do = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\wscript.exe" -Argument "//B `"$PSScriptRoot\zapusk.vbs`"" -WorkingDirectory $PSScriptRoot
$when = New-ScheduledTaskTrigger -AtLogOn -User $me
$how = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$who = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $do -Trigger $when -Settings $how -Principal $who -Force | Out-Null
Start-ScheduledTask -TaskName $name; 'автозапуск включён'
