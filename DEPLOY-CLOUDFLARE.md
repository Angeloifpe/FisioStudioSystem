# Publicar o sistema na Cloudflare

Como fica na nuvem:

```
navegador ──> Cloudflare Worker "fisiostudio"  (https://fisiostudio.<sua-conta>.workers.dev)
               ├── arquivos do front (clinica-front/dist)
               └── API Express (clinica-api/src/worker.ts)
                       │  Hyperdrive (guarda as conexões abertas)
                       ▼
                   PostgreSQL no Supabase (projeto "fisiostudio", São Paulo)
```

Front e API ficam no mesmo endereço, então o front acha a API sozinho.

Plano grátis da Cloudflare: cada requisição tem pouca CPU (10 ms). Por isso as senhas
usam PBKDF2 (Web Crypto, nativo) em vez de bcrypt. Contas antigas em bcrypt continuam
entrando, e a senha é regravada no formato novo no primeiro login. Se o login começar
a dar erro **1102 (Worker exceeded CPU)**, a saída é o plano Workers Paid (US$ 5/mês).

## Jeito rápido

Redefina a senha do banco no Supabase (passo 1 abaixo) e clique duas vezes em
`clinica-api\publicar-nuvem.bat`. Ele faz os passos 2 a 7 e pode ser rodado de novo.
Precisa do PostgreSQL instalado no PC (usa o `psql`).

## Primeira publicação (passo a passo manual)

Todos os comandos rodam no PowerShell, dentro de `clinica-api`, a não ser quando indicado.

### 1. Senha e endereço do banco (Supabase)

1. Entre em https://supabase.com/dashboard e abra o projeto **fisiostudio**.
2. **Project Settings → Database → Reset database password**. Anote a senha.
3. Clique em **Connect** (no topo) e copie a string do **Session pooler** (porta 5432):
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`
   Troque `[YOUR-PASSWORD]` pela senha. Essa é a **string de conexão** usada abaixo.
   Não a coloque em arquivos do repositório.

### 2. Criar as tabelas no Supabase

Clique duas vezes em `clinica-db\publicar-banco.bat` e cole a string de conexão.
Ele aplica `001` e `003` em diante, roda os testes de regras (`002`, desfeitos no final) e
bloqueia o acesso às tabelas pela API pública do Supabase (`clinica-db\nuvem\bloquear-api-publica.sql`).

### 3. Entrar na Cloudflare

```powershell
npx wrangler login
```

Abre o navegador para você autorizar.

### 4. Criar o Hyperdrive (ponte entre o Worker e o banco)

```powershell
npx wrangler hyperdrive create fisiostudio-db --connection-string="COLE_A_STRING_DE_CONEXAO" --caching-disabled --origin-connection-limit 5
```

O cache fica desligado: com ele, a agenda mostraria horários desatualizados por até 1 minuto.

Copie o `id` que aparecer para `clinica-api\wrangler.jsonc`, no lugar de `COLOQUE_AQUI_O_ID_DO_HYPERDRIVE`.

### 5. Chave dos tokens de login

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
npx wrangler secret put JWT_SECRET
```

Cole o texto gerado pelo primeiro comando quando o segundo pedir. Se ele perguntar se
deve criar o Worker, responda que sim.

### 6. Publicar

```powershell
npm run cf:deploy
```

No final aparece o endereço: `https://fisiostudio.<sua-conta>.workers.dev`.
Teste em `/saude`, que deve mostrar `"banco":"ok"`.

### 7. Criar a conta da clínica no banco da nuvem

```powershell
$env:DATABASE_URL = "COLE_A_STRING_DE_CONEXAO"
npm run criar-admin -- email@daclinica.com.br UmaSenhaForte
Remove-Item Env:DATABASE_URL
```

## Confirmação do WhatsApp no cadastro

No cadastro, o paciente recebe um código de 6 dígitos no WhatsApp e só cria a conta
depois de digitá-lo. As mensagens saem pela API oficial do WhatsApp (WhatsApp Cloud API,
da Meta). Enquanto ela não for configurada, o Worker publicado continua com o cadastro
sem código, como antes. No PC (`npm run dev`) o código aparece no terminal da API.

1. Em [developers.facebook.com](https://developers.facebook.com), crie um app do tipo
   **Empresa** e adicione o produto **WhatsApp**. Ligue um número de telefone só para a
   clínica (um número que não esteja em uso no app do WhatsApp).
2. No **Gerenciador do WhatsApp**, crie um modelo de mensagem:
   - categoria **Autenticação**, nome `codigo_confirmacao`, idioma **Português (BR)**;
   - entrega por **Copiar código**.
   Espere a Meta aprovar o modelo.
3. Gere um token permanente: no **Business Manager**, em Usuários do sistema, crie um
   usuário do sistema, dê acesso ao app e à conta do WhatsApp e gere um token com as
   permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
   (O token temporário da tela "Configuração da API" vence em 24 horas.)
4. Copie o **ID do número de telefone** da tela "Configuração da API" e grave os dois na
   Cloudflare:

```powershell
npx wrangler secret put WHATSAPP_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
```

5. Publique de novo (`npm run cf:deploy`). Com as duas variáveis definidas, o cadastro
   passa a exigir o código.

Se o modelo tiver outro nome ou idioma, adicione em `vars` no `wrangler.jsonc`:
`"WHATSAPP_TEMPLATE": "outro_nome"` e `"WHATSAPP_TEMPLATE_IDIOMA": "pt_BR"`. Para desligar
a confirmação sem apagar os secrets, use `"WHATSAPP_MODO": "desligado"`.

Limites: o código vale 10 minutos e aceita 5 tentativas erradas. Cada telefone pode pedir
um código por minuto e 5 por hora (20 por hora por IP). Se a Meta recusar o envio, o erro
aparece nos logs do Worker (`npx wrangler tail`).

## Atualizar depois

| Mudou | Faça |
|---|---|
| Front (`clinica-front/src`) | `npm run build` no `clinica-front`, depois `npm run cf:deploy` no `clinica-api` |
| API (`clinica-api/src`) | `npm run cf:deploy` |
| Banco (nova migração `022_...sql`) | `clinica-db\publicar-banco.bat`, que aplica só as novas |

## Testar o Worker no PC antes de publicar

```powershell
npm run cf:dev
```

Abre em http://localhost:8787 usando o banco do PC (o `DATABASE_URL` do `.env`).
`npm run dev` continua funcionando como antes (http://localhost:3333/teste/app/).

## Domínio próprio

Cloudflare → Workers & Pages → fisiostudio → Settings → Domains & Routes → Add → Custom domain.
O domínio precisa estar na Cloudflare.
