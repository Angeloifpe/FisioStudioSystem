/**
 * Hash de senhas com PBKDF2-SHA256 (Web Crypto), que roda nativo tanto no Node
 * quanto na Cloudflare Workers (onde o bcrypt em JavaScript gasta CPU demais).
 *
 * Formato guardado em usuarios.senha_hash:
 *   pbkdf2$<iteracoes>$<sal base64>$<hash base64>
 *
 * Senhas antigas em bcrypt ($2a$/$2b$...) continuam valendo: conferirSenha
 * aceita os dois formatos, e precisaRefazer() indica quando regravar o hash.
 */
const ITERACOES = 100_000; // máximo aceito pela Web Crypto da Cloudflare
const BYTES_SAL = 16;
const BYTES_HASH = 32;

const paraBase64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const deBase64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));

async function derivar(senha: string, sal: Uint8Array, iteracoes: number): Promise<Uint8Array> {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal as BufferSource, iterations: iteracoes },
    chave,
    BYTES_HASH * 8,
  );
  return new Uint8Array(bits);
}

function iguais(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a[i] ^ b[i];
  return dif === 0;
}

export async function gerarHashSenha(senha: string): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(BYTES_SAL));
  const hash = await derivar(senha, sal, ITERACOES);
  return `pbkdf2$${ITERACOES}$${paraBase64(sal)}$${paraBase64(hash)}`;
}

export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  if (guardado.startsWith('pbkdf2$')) {
    const [, iter, sal, hash] = guardado.split('$');
    const iteracoes = Number(iter);
    if (!Number.isInteger(iteracoes) || iteracoes < 1 || !sal || !hash) return false;
    return iguais(await derivar(senha, deBase64(sal), iteracoes), deBase64(hash));
  }
  if (guardado.startsWith('$2')) {
    // Legado: bcrypt (contas criadas antes da troca). Carregado só quando preciso.
    const { default: bcrypt } = await import('bcryptjs');
    return bcrypt.compare(senha, guardado);
  }
  return false;
}

/** true quando o hash guardado é de um formato antigo e deve ser regravado. */
export function precisaRefazer(guardado: string): boolean {
  return !guardado.startsWith(`pbkdf2$${ITERACOES}$`);
}
