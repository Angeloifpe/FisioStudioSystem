/**
 * Entrada da API na Cloudflare Workers (wrangler.jsonc aponta para cá).
 * No PC a entrada continua sendo src/index.ts (npm run dev).
 *
 * O Express roda sem mudanças: httpServerHandler liga o servidor HTTP do Node
 * (app.listen) às requisições que chegam ao Worker. Os arquivos do front
 * (clinica-front/dist) são entregues pela própria Cloudflare antes de chegar aqui.
 */
import './worker-env';
import { httpServerHandler } from 'cloudflare:node';
import { app } from './app';

const PORTA = 3333;
app.listen(PORTA);

export default httpServerHandler({ port: PORTA });
