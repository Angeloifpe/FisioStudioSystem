# Publica tudo na nuvem: banco (Supabase), Hyperdrive, chave dos tokens, Worker e
# conta da clínica. Pode rodar de novo: só faz o que faltar.
# As senhas digitadas aqui não são salvas em nenhum arquivo.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
chcp 65001 > $null
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Ler-Segredo([string]$texto) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host $texto -AsSecureString))
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
function Wrangler { & node 'node_modules/wrangler/bin/wrangler.js' @args }
function Conferir([string]$etapa) { if ($LASTEXITCODE -ne 0) { throw "Falhou: $etapa" } }
function Passo([string]$t) { Write-Host "`n=== $t ===" -ForegroundColor Cyan }

$psql = (Get-Command psql -ErrorAction SilentlyContinue).Source
if (-not $psql) {
  $psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue | Select-Object -Last 1 -ExpandProperty FullName
}
if (-not $psql) { throw 'psql não encontrado. Instale o PostgreSQL.' }

try {
  Passo '1/6 Dependências e login na Cloudflare'
  if (-not (Test-Path 'node_modules\wrangler\bin\wrangler.js')) { & npm.cmd install; Conferir 'npm install' }
  $quem = (Wrangler whoami --json | Out-String)
  if ($quem -notmatch '"loggedIn":\s*true') { Wrangler login; Conferir 'login na Cloudflare' }

  Passo '2/6 Conexão com o Supabase'
  Write-Host 'No Supabase: projeto fisiostudio > Connect > Session pooler (porta 5432).'
  Write-Host 'Cole como aparece lá, sem trocar [YOUR-PASSWORD].'
  $modelo = (Read-Host 'String de conexão').Trim()
  if ($modelo -notmatch '^postgres(ql)?://([^:@/]+)(:.*)?@([^:/@]+):5432/([^?]+)') { throw 'String inválida. Use a do Session pooler, porta 5432.' }
  $usuario = $Matches[2]; $servidor = $Matches[4]; $base = $Matches[5]
  $senha = Ler-Segredo 'Senha do banco'
  if (-not $senha) { throw 'A senha não pode ficar vazia.' }
  $url = "postgresql://${usuario}:$([Uri]::EscapeDataString($senha))@${servidor}:5432/$base"
  $urlPsql = "${url}?sslmode=require"

  Passo '3/6 Banco de dados'
  # Mesmo fuso do PC: as funções da clínica usam a data e a hora do banco
  & $psql -d $urlPsql -v ON_ERROR_STOP=1 -q -c "ALTER DATABASE $base SET timezone = 'America/Sao_Paulo'"
  Conferir 'conexão com o banco (confira a senha)'
  $env:FISIO_DB_URL = $urlPsql
  & ..\clinica-db\publicar-banco.ps1

  Passo '4/6 Hyperdrive'
  $cfg = Join-Path $PSScriptRoot 'wrangler.jsonc'
  $texto = [IO.File]::ReadAllText($cfg)
  if ($texto.Contains('COLOQUE_AQUI_O_ID_DO_HYPERDRIVE')) {
    # Sem cache: a agenda precisa mostrar sempre o que está no banco agora
    $saida = (Wrangler hyperdrive create fisiostudio-db "--connection-string=$url" --caching-disabled --origin-connection-limit 5 --sslmode require --no-update-config | Out-String)
    Conferir 'criar o Hyperdrive'
    if ($saida -notmatch '"id":\s*"([0-9a-f]{32})"') { throw 'O Hyperdrive foi criado, mas o id não foi encontrado. Copie-o do painel da Cloudflare para o wrangler.jsonc.' }
    [IO.File]::WriteAllText($cfg, $texto.Replace('COLOQUE_AQUI_O_ID_DO_HYPERDRIVE', $Matches[1]))
  }
  elseif ($texto -match '"id":\s*"([0-9a-f]{32})"') {
    Wrangler hyperdrive update $Matches[1] "--connection-string=$url" --caching-disabled --origin-connection-limit 5 --sslmode require | Out-Null
    Conferir 'atualizar o Hyperdrive'
  }

  Passo '5/6 Conta da clínica (administradora)'
  $temAdmin = & $psql -d $urlPsql -tAc "SELECT count(*) FROM usuarios WHERE papel = 'ADMIN'"
  Conferir 'consultar a conta da clínica'
  if ("$temAdmin".Trim() -eq '0') {
    $email = Read-Host 'E-mail da clínica'
    $s1 = Ler-Segredo 'Senha da clínica (8 caracteres ou mais, sem aspas duplas)'
    $s2 = Ler-Segredo 'Repita a senha'
    if ($s1 -cne $s2 -or $s1.Length -lt 8 -or $s1.Contains('"')) { throw 'Senhas diferentes, curtas ou com aspas. Rode o script de novo.' }
    $env:DATABASE_URL = "${url}?sslmode=no-verify"
    & node 'node_modules/tsx/dist/cli.mjs' 'src/scripts/criar-admin.ts' $email $s1
    Conferir 'criar a conta da clínica'
  } else { Write-Host 'Já existe.' }

  Passo '6/6 Publicar o Worker'
  # Na primeira vez a chave dos tokens vai junto com o deploy (o Worker não inicia sem ela)
  $segredos = ''
  try { $segredos = (Wrangler secret list | Out-String) } catch { }
  if ($segredos -match 'JWT_SECRET') { Wrangler deploy }
  else {
    $arq = Join-Path $env:TEMP ([Guid]::NewGuid().ToString() + '.json')
    try {
      $chave = & node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64url'))"
      [IO.File]::WriteAllText($arq, "{`"JWT_SECRET`":`"$chave`"}")
      Wrangler deploy --secrets-file $arq
    } finally { if (Test-Path $arq) { Remove-Item $arq -Force } }
  }
  Conferir 'publicar o Worker'
  Write-Host "`nPronto! Abra o endereço acima (https://fisiostudio....workers.dev)." -ForegroundColor Green
}
catch { Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red; exit 1 }
finally {
  Remove-Item Env:FISIO_DB_URL, Env:DATABASE_URL -ErrorAction SilentlyContinue
}
