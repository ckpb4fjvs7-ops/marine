param([string]$SourceIp = '', [int]$Port = 0)
# Windows PowerShell 2.0 and Windows 7: no NetSecurity module is required.
$ErrorActionPreference = 'Stop'
$lanDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$lanIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$lanPrincipal = New-Object Security.Principal.WindowsPrincipal($lanIdentity)
if (-not $lanPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Right-click ALLOW-LAN-FIREWALL.cmd and choose Run as administrator.' }
if (-not $SourceIp) { $SourceIp = Read-Host 'Actual JRC device IPv4 address (IP ADDR)' }
if (-not $Port) { $lanInputPort = Read-Host 'UDP receive port / JRC PORT No. (example 10110)'; $Port = [int]$lanInputPort }
$lanParsedIp = $null
if (-not [Net.IPAddress]::TryParse($SourceIp, [ref]$lanParsedIp) -or $lanParsedIp.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or $SourceIp -ne $lanParsedIp.ToString() -or $SourceIp -eq '0.0.0.0' -or [int]$SourceIp.Split('.')[0] -ge 224 -or [int]$SourceIp.Split('.')[0] -eq 127) { throw 'Enter the actual JRC IPv4 address, not a multicast, loopback, or unspecified address.' }
if ($Port -lt 1 -or $Port -gt 65535) { throw 'UDP port must be 1..65535.' }
$lanExeName = 'MarineLanBridge35.exe'
if (Test-Path -LiteralPath (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\clr.dll')) { $lanExeName = 'MarineLanBridge.exe' }
$lanExePath = Join-Path $lanDirectory $lanExeName
if (-not (Test-Path -LiteralPath $lanExePath)) { throw 'Extract the complete ZIP first. The LAN executable is missing.' }
$lanRuleName = "MARINE360 LAN UDP $Port from $SourceIp"
Write-Output "Allowing inbound UDP $Port only from $SourceIp to $lanExePath"
& (Join-Path $env:WINDIR 'System32\netsh.exe') advfirewall firewall add rule "name=$lanRuleName" dir=in action=allow "program=$lanExePath" protocol=UDP "localport=$Port" "remoteip=$SourceIp" profile=any enable=yes
if ($LASTEXITCODE -ne 0) { throw 'Windows did not add the LAN firewall rule.' }
Write-Output "To remove the rule: netsh advfirewall firewall delete rule name=`"$lanRuleName`""
