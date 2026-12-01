@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dados-demo-nuvem.ps1"
echo.
pause
