@echo off
setlocal
title MARINE360 LAN Firewall
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0allow-lan-firewall.ps1"
echo.
pause
