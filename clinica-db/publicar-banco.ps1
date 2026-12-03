# =============================================================================
# Aplica as migrações do banco num PostgreSQL na nuvem (ex.: Supabase)
#
# Uso: clique duas vezes em publicar-banco.bat
#   ou: powershell -ExecutionPolicy Bypass -File publicar-banco.ps1
#
# Pede a string de conexão (não fica salva em lugar nenhum). No Supabase, use a
# do "Session pooler" (Project Settings > Database > Connection string), porta 5432.
#
# Guarda em "schema_migracoes" quais arquivos já foram aplicados; rodar de novo
# aplica só os novos (022_..., 023_...). Num banco vazio, roda também os testes
# de regras de negócio (002_testes.sql, que desfaz tudo no final com ROLLBACK).
# =============================================================================
$ErrorActionPreference = 'Stop'
$pasta = $PSScriptRoot

chcp 65001 > $null
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Find-Psql {
  $cmd = Get-Command psql -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $achado = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Directory.Parent.Name -replace '\D', '') } -Descending |
    Select-Object -First 1
  if ($achado) { return $achado.FullName }
  return $null
}

function Ler-Segredo([string]$texto) {
  $seguro = Read-Host $texto -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

Write-Host ''
Write-Host '=== Publicar o banco da clínica na nuvem ===' -ForegroundColor Cyan

$psql = Find-Psql
if (-not $psql) { throw 'psql não encontrado. Instale o PostgreSQL (rode instalar.bat) e tente de novo.' }

$url = $env:FISIO_DB_URL # preenchida pelo publicar-nuvem.ps1
if (-not $url) { $url = Ler-Segredo 'Cole a string de conexão (postgresql://...) com a senha no lugar de [YOUR-PASSWORD]' }
if ([string]::IsNullOrWhiteSpace($url)) { throw 'A string de conexão não pode ficar vazia.' }
$url = $url.Trim()
if ($url -notmatch 'sslmode=') { $url += $(if ($url.Contains('?')) { '&' } else { '?' }) + 'sslmode=require' }

$env:PGCLIENTENCODING = 'UTF8'
$base = @('-d', $url, '-P', 'pager=off', '-v', 'ON_ERROR_STOP=1', '-q')

function Sql([string]$comando) {
  $saida = & $psql @base -tAc $comando
  if ($LASTEXITCODE -ne 0) { throw "Falhou: $comando" }
  return $saida
}

function Aplicar([string]$arquivo) {
  Write-Host "Aplicando $arquivo..."
  & $psql @base -f (Join-Path $pasta $arquivo)
  if ($LASTEXITCODE -ne 0) { throw "Falhou ao aplicar $arquivo (código $LASTEXITCODE). Nada deste arquivo foi registrado." }
}

Write-Host 'Testando a conexão...'
$versao = Sql 'SHOW server_version'
Write-Host "Conectado ao PostgreSQL $versao" -ForegroundColor Green

Sql 'CREATE TABLE IF NOT EXISTS schema_migracoes (arquivo TEXT PRIMARY KEY, aplicado_em TIMESTAMPTZ NOT NULL DEFAULT now())' | Out-Null
$aplicados = @(Sql 'SELECT arquivo FROM schema_migracoes')
$bancoVazio = (Sql "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'usuarios'") -eq '0'

if ($aplicados.Count -eq 0 -and -not $bancoVazio) {
  throw 'O banco já tem tabelas da clínica, mas nenhuma migração registrada em schema_migracoes. Confira manualmente antes de continuar.'
}

# 001 e depois 003, 004, ... em ordem (002 são os testes)
$arquivos = Get-ChildItem (Join-Path $pasta '*.sql') |
  Where-Object { $_.Name -match '^\d{3}_' -and $_.Name -ne '002_testes.sql' } |
  Sort-Object Name | Select-Object -ExpandProperty Name

$novos = 0
foreach ($arquivo in $arquivos) {
  if ($aplicados -contains $arquivo) { continue }
  Aplicar $arquivo
  Sql "INSERT INTO schema_migracoes (arquivo) VALUES ('$arquivo')" | Out-Null
  $novos++
}
if ($novos -eq 0) { Write-Host 'Nenhuma migração nova.' } else { Write-Host "$novos migração(ões) aplicada(s)." -ForegroundColor Green }

if ($bancoVazio) {
  Write-Host 'Banco novo: testando as regras de negócio (002_testes.sql, desfeito no final)...'
  Aplicar '002_testes.sql'
}

# Supabase: bloqueia o acesso direto às tabelas pela API pública do Supabase
# (chave "anon"). Só a API da clínica, com o usuário postgres, acessa os dados.
Aplicar 'nuvem\bloquear-api-publica.sql'

Write-Host ''
Write-Host 'Pronto! Banco publicado.' -ForegroundColor Green
