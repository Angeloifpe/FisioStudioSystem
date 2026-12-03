// Roda a API como Worker no PC (wrangler dev), usando o banco do .env.
//   npm run cf:dev   →   http://localhost:8787
// O wrangler também lê o .env e entrega JWT_SECRET etc. ao Worker.
import 'dotenv/config';
import { spawn } from 'node:child_process';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL não definida no .env (rode iniciar.bat primeiro).');
  process.exit(1);
}

const filho = spawn('npx', ['wrangler', 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: process.env.DATABASE_URL },
});
filho.on('exit', (codigo) => process.exit(codigo ?? 0));
