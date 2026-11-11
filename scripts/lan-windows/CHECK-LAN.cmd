@echo off
setlocal
title MARINE360 LAN Check
cd /d "%~dp0"
if exist "%WINDIR%\Microsoft.NET\Framework\v4.0.30319\clr.dll" (
  "%~dp0MarineLanBridge.exe" --check
) else (
  "%~dp0MarineLanBridge35.exe" --check
)
echo.
echo READY confirms the local service only. Check packet and valid-fix counters in LAN.
pause
