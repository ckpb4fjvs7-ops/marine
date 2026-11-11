@echo off
setlocal
title MARINE360 LAN
cd /d "%~dp0"
if exist "%WINDIR%\Microsoft.NET\Framework\v4.0.30319\clr.dll" (
  "%~dp0MarineLanBridge.exe" --allow-origin https://marine360.onrender.com
) else (
  "%~dp0MarineLanBridge35.exe" --allow-origin https://marine360.onrender.com
)
echo.
echo LAN service stopped. If it reports port in use, run CHECK-LAN.cmd.
pause
