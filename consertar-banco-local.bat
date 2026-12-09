@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Transcript -Path %~dp0clinica-db\log-conserto.txt -Force | Out-Null; & %~dp0clinica-db\consertar-banco-local.ps1; Stop-Transcript | Out-Null"
echo.
echo === Fim - pode fechar esta janela ===
pause
