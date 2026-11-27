import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, PoolClient, types } from 'pg';
import { config } from './config';

// DATE vem como texto 'AAAA-MM-DD' (sem conversão de fuso)
types.setTypeParser(1082, (valor) => valor);
// BIGINT (ex.: COUNT) vem como número
types.setTypeParser(20, (valor) => Number(valor));

/**
 * No Node (npm run dev, scripts) existe um pool único para o processo todo.
 *
 * Na Cloudflare Workers uma conexão não pode ser reaproveitada entre requisições,
 * então cada requisição abre o próprio pool (o Hyperdrive guarda as conexões
 * abertas com o banco, então isso é rápido) e o fecha no final.
 * Veja conexaoPorRequisicao() e src/worker.ts.
 */
let poolGlobal: Pool | null = null;
const poolDaRequisicao = new AsyncLocalStorage<Pool>();

function novoPool() {
  return new Pool({ connectionString: config.databaseUrl, max: 5 });
}

function poolAtual(): Pool {
  const daRequisicao = poolDaRequisicao.getStore();
  if (daRequisicao) return daRequisicao;
  poolGlobal ??= novoPool();
  return poolGlobal;
}

/** Usa um pool só desta requisição enquanto `fn` roda (Cloudflare Workers). */
export function conexaoPorRequisicao<T>(fn: () => T, aoTerminar: (fechar: () => Promise<void>) => void): T {
  const pool = novoPool();
  aoTerminar(() => pool.end());
  return poolDaRequisicao.run(pool, fn);
}

/** Mesma interface do Pool do pg, sempre apontando para o pool certo. */
export const pool = {
  query: ((...args: Parameters<Pool['query']>) => (poolAtual().query as any)(...args)) as Pool['query'],
  connect: (): Promise<PoolClient> => poolAtual().connect(),
  end: async () => {
    if (poolGlobal) await poolGlobal.end();
    poolGlobal = null;
  },
};

export async function query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const resultado = await pool.query(sql, params);
  return resultado.rows as T[];
}

export async function queryOne<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
  const linhas = await query<T>(sql, params);
  return linhas[0] ?? null;
}

/** Executa várias operações numa única transação. */
export async function transacao<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}
