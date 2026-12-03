/**
 * Completa os dados de demonstração que já estão no banco, sem recriá-los:
 *   - toda consulta realizada (pilates/fisioterapia) ganha uma evolução detalhada;
 *   - evoluções curtas (uma frase) viram evoluções detalhadas, mantendo a frase;
 *   - pacientes demo da lista QUEIXAS_DEMO sem queixa ganham a queixa inicial.
 * Só mexe em pacientes *@demo.clinica. Pode rodar mais de uma vez.
 *
 *   npx tsx src/scripts/completar-evolucoes-demo.ts
 */
import { pool } from '../db';
import { evolucaoDemo, QUEIXAS_DEMO } from './evolucoes-demo';

const DOMINIO = '@demo.clinica';

async function main() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const admin = await c.query(`SELECT id FROM usuarios WHERE papel = 'ADMIN' ORDER BY criado_em LIMIT 1`);
    const adminId = admin.rows[0]?.id;
    if (!adminId) throw new Error('Nenhuma conta da clínica encontrada');

    // 1) Consultas realizadas sem evolução
    const semEvolucao = await c.query(
      `SELECT a.id, a.paciente_id, h.modalidade, (h.inicio AT TIME ZONE 'America/Sao_Paulo')::date AS dia
         FROM agendamentos a
         JOIN horarios h ON h.id = a.horario_id
         JOIN pacientes p ON p.id = a.paciente_id
         JOIN usuarios u ON u.id = p.usuario_id
        WHERE u.email LIKE '%' || $1 AND a.status = 'REALIZADO' AND h.modalidade <> 'AVALIACAO'
          AND NOT EXISTS (SELECT 1 FROM registros_atendimento r WHERE r.agendamento_id = a.id)`,
      [DOMINIO],
    );
    for (const a of semEvolucao.rows) {
      await c.query(
        `INSERT INTO registros_atendimento (paciente_id, agendamento_id, data_atendimento, observacoes, criado_por, criado_em, atualizado_em)
         VALUES ($1, $2, $3, $4, $5, $3::date + time '20:00', $3::date + time '20:00')`,
        [a.paciente_id, a.id, a.dia, evolucaoDemo(a.modalidade, a.id), adminId],
      );
    }

    // 2) Evoluções curtas → detalhadas
    const curtas = await c.query(
      `SELECT r.id, r.agendamento_id, r.observacoes, COALESCE(h.modalidade::text, 'PILATES') AS modalidade
         FROM registros_atendimento r
         JOIN pacientes p ON p.id = r.paciente_id
         JOIN usuarios u ON u.id = p.usuario_id
         LEFT JOIN agendamentos a ON a.id = r.agendamento_id
         LEFT JOIN horarios h ON h.id = a.horario_id
        WHERE u.email LIKE '%' || $1 AND char_length(COALESCE(r.observacoes, '')) < 120`,
      [DOMINIO],
    );
    for (const r of curtas.rows) {
      await c.query(`UPDATE registros_atendimento SET observacoes = $2 WHERE id = $1`,
        [r.id, evolucaoDemo(r.modalidade, r.agendamento_id || r.id, r.observacoes || undefined)]);
    }

    // 3) Queixa inicial
    let queixas = 0;
    for (const [email, q] of Object.entries(QUEIXAS_DEMO)) {
      const p = await c.query(
        `SELECT p.id FROM pacientes p JOIN usuarios u ON u.id = p.usuario_id
          WHERE u.email = $1 AND NOT EXISTS (SELECT 1 FROM queixas_pacientes qp WHERE qp.paciente_id = p.id)`,
        [email + DOMINIO],
      );
      if (!p.rows[0]) continue;
      await c.query(`SELECT fn_salvar_queixa($1, $2, (current_date - make_interval(months => $3))::date, $4, $5)`,
        [p.rows[0].id, q.queixa, q.meses, q.diagnostico, q.diagnostico === null]);
      queixas++;
    }

    // 4) Pedidos de cancelamento antigos (esperando decisão) viram cancelamentos
    //    registrados: o paciente cancela direto, a clínica só acompanha em Pedidos
    const pendentes = await c.query(
      `SELECT a.id, a.paciente_id, a.motivo_cancelamento FROM agendamentos a
         JOIN pacientes p ON p.id = a.paciente_id JOIN usuarios u ON u.id = p.usuario_id
        WHERE u.email LIKE '%' || $1 AND a.status = 'CANCELAMENTO_SOLICITADO'`,
      [DOMINIO],
    );
    for (const a of pendentes.rows) {
      await c.query(`UPDATE agendamentos SET status = 'AGENDADO', cancelamento_solicitado_em = NULL WHERE id = $1`, [a.id]);
      await c.query(`SELECT fn_cancelar_pelo_paciente($1, $2, $3)`, [a.id, a.paciente_id, a.motivo_cancelamento]);
    }

    await c.query('COMMIT');
    console.log(`Evoluções criadas: ${semEvolucao.rowCount} · detalhadas: ${curtas.rowCount} · queixas: ${queixas} · pedidos convertidos: ${pendentes.rowCount}`);
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
