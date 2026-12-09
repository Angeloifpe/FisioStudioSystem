# =============================================================================
# Conserta o banco local (uma vez só) e aplica as atualizações que faltam.
# Veja consertar-banco-local.sql para o que é corrigido.
# Uso: clique duas vezes em consertar-banco-local.bat (na pasta Clinica_Fisioterapia)
# =============================================================================
$ErrorActionPreference = 'Stop'
$pasta = $PSScriptRoot
chcp 65001 > $null
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
if (-not $psql) { throw 'psql.exe não encontrado em C:\Program Files\PostgreSQL.' }

$seguro = Read-Host 'Senha do usuário postgres' -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro))
$env:PGCLIENTENCODING = 'UTF8'

Write-Host ''
Write-Host '1) Consertando o banco local (consertar-banco-local.sql)...'
& $psql -U postgres -h localhost -p 5432 -d clinica -P pager=off -v ON_ERROR_STOP=1 -q -f (Join-Path $pasta 'consertar-banco-local.sql')
if ($LASTEXITCODE -ne 0) { throw "O conserto falhou (código $LASTEXITCODE). Nada foi alterado." }
Write-Host 'Conserto aplicado.' -ForegroundColor Green

Write-Host ''
Write-Host '2) Aplicando as atualizações que faltam (instalar.ps1)...'
& (Join-Path $pasta 'instalar.ps1')
