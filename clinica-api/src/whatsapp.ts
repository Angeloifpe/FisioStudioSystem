/**
 * Confirmação do WhatsApp no cadastro: gera o código de 6 dígitos e envia
 * pela WhatsApp Cloud API (API oficial da Meta), que é só uma chamada HTTP e
 * por isso roda igual no Node e na Cloudflare Workers.
 *
 * Modos (variável WHATSAPP_MODO; sem ela, o modo é escolhido sozinho):
 *   meta      envia de verdade. Precisa de WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID.
 *   console   não envia: mostra o código no terminal da API. Padrão no PC.
 *   desligado cadastro sem código, como antes. Padrão na Cloudflare enquanto
 *             o WhatsApp não estiver configurado.
 *
 * O código nunca é guardado: no banco fica só um HMAC dele (codigos_whatsapp).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config';
import { ErroHttp } from './erros';

export type ModoWhatsApp = 'meta' | 'console' | 'desligado';

/** Minutos que o código vale. */
export const VALIDADE_MINUTOS = 10;
/** Espera mínima entre dois envios para o mesmo telefone. */
export const ESPERA_REENVIO_SEGUNDOS = 60;
/** Envios por telefone e por IP numa hora. */
export const ENVIOS_POR_HORA_TELEFONE = 5;
export const ENVIOS_POR_HORA_IP = 20;
/** Tentativas erradas até o código deixar de valer. */
export const TENTATIVAS_MAXIMAS = 5;

export function modoWhatsApp(): ModoWhatsApp {
  const escolhido = process.env.WHATSAPP_MODO?.trim().toLowerCase();
  if (escolhido === 'meta' || escolhido === 'console' || escolhido === 'desligado') return escolhido;
  if (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) return 'meta';
  return process.env.FISIO_WORKER ? 'desligado' : 'console';
}

/** Telefone só com dígitos, com 55 na frente: '81912345678' -> '5581912345678'. */
export function normalizarTelefone(telefone: string): string {
  const digitos = telefone.replace(/\D/g, '');
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) return digitos;
  throw new ErroHttp(400, 'Informe o telefone com DDD');
}

/** Código de 6 dígitos sorteado com o gerador seguro (sem viés). */
export function gerarCodigo(): string {
  const limite = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const sorteio = new Uint32Array(1);
  do crypto.getRandomValues(sorteio); while (sorteio[0] >= limite);
  return String(sorteio[0] % 1_000_000).padStart(6, '0');
}

export function hashCodigo(telefone: string, codigo: string): string {
  return createHmac('sha256', config.jwtSecret).update(`whatsapp:${telefone}:${codigo}`).digest('hex');
}

export function codigoConfere(telefone: string, codigo: string, hashGuardado: string): boolean {
  const a = Buffer.from(hashCodigo(telefone, codigo), 'hex');
  const b = Buffer.from(hashGuardado, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Envia o código. Na Meta a mensagem sai por um template de autenticação
 * aprovado (categoria "Autenticação", com o botão "Copiar código").
 */
export async function enviarCodigo(telefone: string, codigo: string): Promise<void> {
  const modo = modoWhatsApp();
  if (modo === 'console') {
    console.log(`[WhatsApp em modo console] Código de confirmação para +${telefone}: ${codigo}`);
    return;
  }
  if (modo !== 'meta') return;

  const token = process.env.WHATSAPP_TOKEN;
  const numeroId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !numeroId) {
    console.error('WHATSAPP_MODO=meta, mas faltam WHATSAPP_TOKEN e/ou WHATSAPP_PHONE_NUMBER_ID.');
    throw new ErroHttp(503, 'O envio pelo WhatsApp não está configurado. Fale com a clínica.');
  }
  const versao = process.env.WHATSAPP_API_VERSAO || 'v23.0';
  const template = process.env.WHATSAPP_TEMPLATE || 'codigo_confirmacao';
  const idioma = process.env.WHATSAPP_TEMPLATE_IDIOMA || 'pt_BR';
  const comBotao = process.env.WHATSAPP_TEMPLATE_BOTAO !== '0';

  const componentes: unknown[] = [{ type: 'body', parameters: [{ type: 'text', text: codigo }] }];
  if (comBotao) {
    componentes.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: codigo }] });
  }

  let resposta: Response;
  try {
    resposta = await fetch(`https://graph.facebook.com/${versao}/${numeroId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: telefone,
        type: 'template',
        template: { name: template, language: { code: idioma }, components: componentes },
      }),
    });
  } catch (erro) {
    console.error('WhatsApp: falha de rede ao enviar o código', erro);
    throw new ErroHttp(502, 'Não conseguimos enviar o código pelo WhatsApp agora. Tente de novo em instantes.');
  }

  if (!resposta.ok) {
    const detalhe = await resposta.text().catch(() => '');
    console.error(`WhatsApp: a Meta recusou o envio (HTTP ${resposta.status}): ${detalhe}`);
    throw new ErroHttp(502, 'Não conseguimos enviar o código pelo WhatsApp. Confira o número e tente de novo.');
  }
}
