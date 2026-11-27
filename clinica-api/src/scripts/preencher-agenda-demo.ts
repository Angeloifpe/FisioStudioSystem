/**
 * Preenche as vagas da agenda com os pacientes de demonstração que JÁ existem
 * (*@demo.clinica): não cria nem matricula ninguém. Tudo passa pelas regras do
 * banco (limite de turmas e de aulas por semana, vagas, um atendimento por
 * horário); ninguém recebe notificação.
 *
 *   - Pilates: cada aluno matriculado ganha turmas fixas nas turmas mais vazias,
 *     até 4 por semana (as aulas futuras são reservadas pela turma). Nos dias desta
 *     semana que já passaram, os alunos entram nas aulas das turmas deles como
 *     consultas realizadas, com evolução.
 *   - Fisioterapia: pacientes matriculados em fisioterapia ocupam os horários
 *     livres (futuros e os desta semana que já passaram, como realizados).
 *   - Avaliação: pacientes que aguardam avaliação ocupam horários futuros livres.
 *
 * Pode rodar mais de uma vez (só completa o que falta).
 *
 *   npm run preencher-agenda-demo
 */
import { pool } from '../db';
import { evolucaoDemo } from './evolucoes-demo';

const DOMINIO = '@demo.clinica';
const META_FISIO = 0.95;
const TZ = 'America/Sao_Paulo';

async function main() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const admin = (await c.query(`SELECT id FROM usuarios WHERE papel = 'ADMIN' ORDER BY criado_em LIMIT 1`)).rows[0]?.id;
    if (!admin) throw new Error('Nenhuma conta da clínica encontrada');

    async function tentar(sql: string, params: unknown[]): Promise<boolean> {
      await c.query('SAVEPOINT t');
      try { await c.query(sql, params); await c.query('RELEASE SAVEPOINT t'); return true; }
      catch { await c.query('ROLLBACK TO SAVEPOINT t'); return false; }
    }

    /** Agenda num horário que já passou e registra como realizado, com evolução. */
    async function realizadoNoPassado(pac: string, horario: string, modalidade: string, fixo?: string): Promise<boolean> {
      await c.query('SAVEPOINT p');
      try {
        const a = await c.query(
          `INSERT INTO agendamentos (paciente_id, horario_id, fixo_id) VALUES ($1, $2, $3) RETURNING id`, [pac, horario, fixo ?? null]);
        const id = a.rows[0].id as string;
        await c.query(`UPDATE agendamentos SET status = 'REALIZADO', presenca_registrada_em = now() WHERE id = $1`, [id]);
        await c.query(
          `INSERT INTO registros_atendimento (paciente_id, agendamento_id, data_atendimento, observacoes, criado_por)
           SELECT $1, $2, (h.inicio AT TIME ZONE $4)::date, $3, $5 FROM horarios h WHERE h.id = $6`,
          [pac, id, evolucaoDemo(modalidade, id), TZ, admin, horario]);
        await c.query('RELEASE SAVEPOINT p');
        return true;
      } catch { await c.query('ROLLBACK TO SAVEPOINT p'); return false; }
    }

    const ocupacao = async (modalidade: string) => (await c.query(
      `SELECT count(*)::int horarios, sum(h.capacidade)::int vagas,
              sum((SELECT count(*) FROM agendamentos a WHERE a.horario_id = h.id AND a.status <> 'CANCELADO'))::int ocupadas
         FROM horarios h WHERE h.modalidade = $1 AND h.inicio > now() AND NOT h.cancelado AND NOT h.bloqueado`, [modalidade])).rows[0];

    // ---------------- Pilates: mais turmas fixas para os alunos que já existem ----------------
    const alunos = (await c.query(
      `SELECT p.id FROM pacientes p JOIN usuarios u ON u.id = p.usuario_id
        WHERE u.email LIKE '%' || $1 AND p.situacao = 'LIBERADO' AND p.liberado_pilates ORDER BY p.nome_completo`, [DOMINIO])).rows.map((r) => r.id as string);
    let turmasNovas = 0;
    for (let rodada = 0; rodada < 4; rodada++) {
      for (const pac of alunos) {
        const meus = (await c.query(`SELECT dia_semana FROM pilates_fixos WHERE paciente_id = $1 AND ativo`, [pac])).rows.map((r) => r.dia_semana as number);
        if (meus.length >= 4) continue;
        // Turma mais vazia num dia em que o aluno ainda não tem turma
        const opcoes = (await c.query(
          `SELECT g.dia_semana, to_char(g.inicio, 'HH24:MI') hora, count(f.id)::int fixos
             FROM pilates_grade g LEFT JOIN pilates_fixos f ON f.ativo AND f.dia_semana = g.dia_semana AND f.hora = g.inicio
            WHERE g.dia_semana BETWEEN 1 AND 5 AND NOT (g.dia_semana = ANY ($1::smallint[]))
            GROUP BY 1, 2 HAVING count(f.id) < 7 ORDER BY 3, random()`, [meus])).rows;
        for (const t of opcoes) {
          if (await tentar(`SELECT fn_fixar_pilates($1, $2::smallint, $3::time)`, [pac, t.dia_semana, t.hora])) { turmasNovas++; break; }
        }
      }
    }

    // Dias desta semana que já passaram: alunos entram nas aulas das turmas deles (realizadas)
    let pilatesPassado = 0;
    const aulasPassadas = (await c.query(
      `SELECT h.id, fn_dia_semana(h.inicio) dia, fn_hora_local(h.inicio) hora
         FROM horarios h
        WHERE h.modalidade = 'PILATES' AND NOT h.cancelado AND h.inicio <= now()
          AND h.inicio >= date_trunc('week', now() AT TIME ZONE $1) AT TIME ZONE $1
        ORDER BY h.inicio`, [TZ])).rows;
    for (const aula of aulasPassadas) {
      const dafTurma = (await c.query(
        `SELECT f.id, f.paciente_id FROM pilates_fixos f
          WHERE f.ativo AND f.dia_semana = $1 AND f.hora = $2
            AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.horario_id = $3 AND a.paciente_id = f.paciente_id)`,
        [aula.dia, aula.hora, aula.id])).rows;
      for (const f of dafTurma) if (await realizadoNoPassado(f.paciente_id, aula.id, 'PILATES', f.id)) pilatesPassado++;
    }

    // ---------------- Fisioterapia ----------------
    const pacFisio = (await c.query(
      `SELECT p.id FROM pacientes p JOIN usuarios u ON u.id = p.usuario_id
        WHERE u.email LIKE '%' || $1 AND p.situacao = 'LIBERADO' AND p.liberado_fisioterapia ORDER BY p.nome_completo`, [DOMINIO])).rows.map((r) => r.id as string);
    let fisioFuturo = 0, fisioPassado = 0;
    if (pacFisio.length) {
      const total = (await ocupacao('FISIOTERAPIA')).horarios;
      const livres = (await c.query(
        `SELECT h.id, h.inicio <= now() AS passou FROM horarios h
          WHERE h.modalidade = 'FISIOTERAPIA' AND NOT h.cancelado AND NOT h.bloqueado
            AND h.inicio >= date_trunc('week', now() AT TIME ZONE $1) AT TIME ZONE $1
            AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.horario_id = h.id AND a.status <> 'CANCELADO')
          ORDER BY h.inicio`, [TZ])).rows;
      const ocupadasFuturo = (await ocupacao('FISIOTERAPIA')).ocupadas;
      let metaFuturo = Math.max(0, Math.round(total * META_FISIO) - ocupadasFuturo);
      let vez = 0;
      for (const h of livres) {
        if (!h.passou && metaFuturo <= 0) continue;
        for (let k = 0; k < pacFisio.length; k++) {
          const pac = pacFisio[(vez + k) % pacFisio.length];
          const ok = h.passou
            ? await realizadoNoPassado(pac, h.id, 'FISIOTERAPIA')
            : await tentar(`INSERT INTO agendamentos (paciente_id, horario_id) VALUES ($1, $2)`, [pac, h.id]);
          if (ok) { vez++; if (h.passou) fisioPassado++; else { fisioFuturo++; metaFuturo--; } break; }
        }
      }
    }

    // ---------------- Avaliação: quem aguarda avaliação ----------------
    const aguardando = (await c.query(
      `SELECT p.id, CASE WHEN q.queixa_principal ILIKE ANY (ARRAY['%joelho%','%tornozelo%','%punho%','%ombro%','%cirurgia%','%operat%']) THEN 'FISIOTERAPIA' ELSE 'PILATES' END AS para
         FROM pacientes p JOIN usuarios u ON u.id = p.usuario_id LEFT JOIN queixas_pacientes q ON q.paciente_id = p.id
        WHERE u.email LIKE '%' || $1 AND p.situacao = 'AGUARDANDO_AVALIACAO'
          AND NOT EXISTS (SELECT 1 FROM agendamentos a JOIN horarios h ON h.id = a.horario_id
                           WHERE a.paciente_id = p.id AND h.modalidade = 'AVALIACAO' AND a.status = 'AGENDADO' AND h.inicio > now())`,
      [DOMINIO])).rows;
    const livresAval = (await c.query(
      `SELECT h.id FROM horarios h
        WHERE h.modalidade = 'AVALIACAO' AND h.inicio > now() AND NOT h.cancelado AND NOT h.bloqueado
          AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.horario_id = h.id AND a.status <> 'CANCELADO')
        ORDER BY h.inicio`)).rows.map((r) => r.id as string);
    let avaliacoes = 0;
    const usados = new Set<string>();
    for (const pac of aguardando) {
      for (const h of livresAval) {
        if (usados.has(h)) continue;
        if (await tentar(`INSERT INTO agendamentos (paciente_id, horario_id, avaliacao_para) VALUES ($1, $2, $3)`, [pac.id, h, pac.para])) { usados.add(h); avaliacoes++; break; }
      }
    }

    await c.query('COMMIT');
    const p = await ocupacao('PILATES'), f = await ocupacao('FISIOTERAPIA'), a = await ocupacao('AVALIACAO');
    console.log(`Pilates: ${turmasNovas} turma(s) fixa(s) nova(s) para ${alunos.length} aluno(s); ${pilatesPassado} aula(s) realizada(s) nesta semana; futuro ${Math.round((100 * p.ocupadas) / p.vagas)}% (${p.ocupadas}/${p.vagas}).`);
    console.log(`Fisioterapia: ${fisioFuturo} sessão(ões) futura(s) e ${fisioPassado} realizada(s) nesta semana; futuro ${f.ocupadas}/${f.horarios}.`);
    console.log(`Avaliação: ${avaliacoes} marcada(s); futuro ${a.ocupadas}/${a.horarios}.`);
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
