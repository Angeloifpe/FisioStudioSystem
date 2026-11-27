// Tipos mínimos dos módulos da Cloudflare usados em src/worker.ts e src/worker-env.ts
declare module 'cloudflare:workers' {
  export const env: { HYPERDRIVE: { connectionString: string } } & Record<string, unknown>;
}

declare module 'cloudflare:node' {
  export function httpServerHandler(opcoes: { port: number }): unknown;
}
