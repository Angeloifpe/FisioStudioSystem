import { queryOne } from './db';

/**
 * Mantém abertos os horários da grade dos próximos 60 dias (fn_manter_agenda_aberta).
 * Roda no máximo uma vez a cada 10 minutos por processo; falha não impede a requisição.
 */
let ultima = 0;
export async function manterAgendaAberta(): Promise<void> {
  if (Date.now() - ultima < 10 * 60 * 1000) return;
  ultima = Date.now();
  try {
    await queryOne('SELECT fn_manter_agenda_aberta() AS n');
  } catch (erro) {
    ultima = 0;
    console.error('Não foi possível abrir a agenda:', (erro as Error).message);
  }
}
