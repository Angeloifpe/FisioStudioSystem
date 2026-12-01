# Cadastra (ou remove) os dados de demonstração no banco da nuvem.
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
function Rodar { & node 'node_modules/tsx/dist/cli.mjs' @args; if ($LASTEXITCODE -ne 0) { throw 'Não terminou. Veja o erro acima; nada dessa etapa foi gravado.' } }

try {
  Write-Host '=== Dados de demonstração na nuvem ===' -ForegroundColor Cyan
  Write-Host '1 = cadastrar   2 = remover'
  $op = (Read-Host 'Opção').Trim()
  if ($op -ne '1' -and $op -ne '2') { throw 'Opção inválida.' }

  Write-Host 'No Supabase: projeto fisiostudio > Connect > Direct > Session pooler (porta 5432).'
  $modelo = (Read-Host 'String de conexão (sem trocar [YOUR-PASSWORD])').Trim()
  if ($modelo -notmatch '^postgres(ql)?://([^:@/]+)(:.*)?@([^:/@]+):5432/([^?]+)') { throw 'String inválida. Use a do Session pooler, porta 5432.' }
  $usuario = $Matches[2]; $servidor = $Matches[4]; $base = $Matches[5]
  $senha = Ler-Segredo 'Senha do banco'
  $env:DATABASE_URL = "postgresql://${usuario}:$([Uri]::EscapeDataString($senha))@${servidor}:5432/${base}?sslmode=no-verify"

  if ($op -eq '2') { Rodar 'src/scripts/dados-demo.ts' '--limpar' }
  else {
    Write-Host 'O site é público: crie uma senha para os pacientes demo (não use demo123).'
    $s1 = Ler-Segredo 'Senha dos pacientes demo (8 caracteres ou mais)'
    $s2 = Ler-Segredo 'Repita a senha'
    if ($s1 -cne $s2 -or $s1.Length -lt 8) { throw 'Senhas diferentes ou curtas. Rode de novo.' }
    $env:FISIO_DEMO_SENHA = $s1
    Write-Host 'Cadastrando. Leva alguns minutos; não feche esta janela.'
    Rodar 'src/scripts/dados-demo.ts'
    Rodar 'src/scripts/preencher-agenda-demo.ts'
    Rodar 'src/scripts/completar-evolucoes-demo.ts'
  }
  Write-Host "`nPronto! Atualize o site." -ForegroundColor Green
}
catch { Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red; exit 1 }
finally { Remove-Item Env:DATABASE_URL, Env:FISIO_DEMO_SENHA -ErrorAction SilentlyContinue }
