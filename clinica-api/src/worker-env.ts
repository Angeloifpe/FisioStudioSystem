/**
 * Primeiro módulo carregado na Cloudflare Workers (antes de app.ts e db.ts).
 * Liga o "modo Worker" e aponta o banco para o Hyperdrive.
 * JWT_SECRET, TIMEZONE etc. já chegam em process.env pelas variáveis e secrets do Worker.
 */
import { env } from 'cloudflare:workers';
import { usarUrlBancoDoWorker } from './config';

process.env.FISIO_WORKER = '1';
// A conexão do Hyperdrive só pode ser lida dentro de uma requisição
usarUrlBancoDoWorker(() => env.HYPERDRIVE.connectionString);