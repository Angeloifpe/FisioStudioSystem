import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { query, queryOne, transacao } from '../db';
import { ErroHttp, naoEncontrado } from '../erros';
import { manterAgendaAberta } from '../agenda';
import { autenticar, somente, usuarioDe } from '../middlewares/auth';

/** Módulo 2 — horários da agenda. */
export const horariosRoutes = Router();
horariosRoutes.use(autenticar);

const modalidades = ['AVALIACAO', 'FISIOTERAPIA', 'PILATES'] as const;
const dataHora = z.string().datetime({ offset: true, message: 'Use data e hora ISO com fuso, ex.: 2026-11-03T14:00:00-03:00' });

/**
 * Horários com vagas restantes.
 * Paciente vê só horários futuros, não bloqueados e com vaga.
 * Cliente vê tudo no período.
 */
horariosRoutes.get('/', async (req, res) => {
  const filtros = z.object({
    de: dataHora.optional(),
    ate: dataHora.optional(),
    modalidade: z.enum(modalidades).optional(),
  }).parse(req.query);

  const admin = usuarioDe(req).papel === 'ADMIN';
  await manterAgendaAberta();

  const horarios = await query(
    `SELECT id, modalidade, inicio, fim, capacidade, bloqueado, vagas_restantes,
            (modalidade <> 'PILATES' OR fn_turma_aceita_remarcacao(id)) AS aceita_remarcacao,
            (modalidade = 'PILATES' AND fn_turma_aceita_experimental(id)) AS aceita_experimental
       FROM vw_horarios_vagas
      WHERE inicio >= COALESCE($1::timestamptz, now())
        AND ($2::timestamptz IS NULL OR inicio < $2)
        AND ($3::modalidade IS NULL OR modalidade = $3)
        AND id IN (SELECT id FROM horarios WHERE NOT cancelado)
        AND ($4 OR (NOT bloqueado AND vagas_restantes > 0
                    AND (fn_dentro_do_funcionamento(inicio, fim) OR id IN (SELECT id FROM horarios WHERE excecao_funcionamento))))
      ORDER BY inicio`,
    [filtros.de ?? null, filtros.ate ?? null, filtros.modalidade ?? null, admin],
  );
  res.json(horarios);
});

const nomesDias = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

/** Horário de funcionamento da clínica, por dia da semana (dia sem faixa = fechado). */
horariosRoutes.get('/funcionamento', async (_req, res) => {
  const faixas = await query<{ dia_semana: number; abre: string; fecha: string }>(
    `SELECT dia_semana, to_char(abre, 'HH24:MI') AS abre, to_char(fecha, 'HH24:MI') AS fecha
       FROM funcionamento ORDER BY dia_semana, abre`,
  );
  res.json([1, 2, 3, 4, 5, 6, 7].map((dia) => {
    const doDia = faixas.filter((f) => f.dia_semana === dia).map(({ abre, fecha }) => ({ abre, fecha }));
    return { dia_semana: dia, dia: nomesDias[dia], aberto: doDia.length > 0, faixas: doDia };
  }));
});

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

/**
 * Cliente troca o horário de funcionamento (substitui todas as faixas).
 * Horários já abertos fora das novas faixas não recebem agendamentos novos;
 * os que têm agendamento aparecem em GET /horarios/fora-do-funcionamento.
 */
horariosRoutes.put('/funcionamento', somente('ADMIN'), async (req, res) => {
  const faixas = z.array(z.object({
    dia_semana: z.number().int().min(1).max(5, 'A clínica funciona de segunda a sexta'),
    abre: hora,
    fecha: hora,
  }).refine((f) => f.fecha > f.abre, { message: 'O fechamento precisa ser depois da abertura', path: ['fecha'] }))
    .min(1, 'Informe pelo menos uma faixa').max(30).parse(req.body);

  for (const dia of new Set(faixas.map((f) => f.dia_semana))) {
    const doDia = faixas.filter((f) => f.dia_semana === dia).sort((a, b) => a.abre.localeCompare(b.abre));
    for (let i = 1; i < doDia.length; i++) {
      if (doDia[i].abre < doDia[i - 1].fecha) {
        throw new ErroHttp(400, `Faixas sobrepostas na ${nomesDias[dia]}`);
      }
    }
  }

  await transacao(async (c) => {
    await c.query('DELETE FROM funcionamento');
    await c.query(
      `INSERT INTO funcionamento (dia_semana, abre, fecha)
       SELECT * FROM unnest($1::smallint[], $2::time[], $3::time[])`,
      [faixas.map((f) => f.dia_semana), faixas.map((f) => f.abre), faixas.map((f) => f.fecha)],
    );
  });
  res.json({ mensagem: 'Horário de funcionamento atualizado', faixas });
});

/** Horários futuros fora do funcionamento que ainda têm agendamentos (a cliente resolve). */
horariosRoutes.get('/fora-do-funcionamento', somente('ADMIN'), async (_req, res) => {
  res.json(await query('SELECT * FROM vw_horarios_fora_do_funcionamento ORDER BY inicio'));
});

const novoHorario = z.object({
  modalidade: z.enum(modalidades),
  inicio: dataHora,
  fim: dataHora,
  /** Fisioterapia na quarta à tarde, com a clínica fechada (só a clínica abre). */
  excecao_funcionamento: z.boolean().default(false),
});

/** Cliente abre um ou vários horários de uma vez. */
horariosRoutes.post('/', somente('ADMIN'), async (req, res) => {
  const lista = z.union([novoHorario, z.array(novoHorario).min(1).max(200)]).parse(req.body);
  const itens = Array.isArray(lista) ? lista : [lista];

  const criados = await query(
    `INSERT INTO horarios (modalidade, inicio, fim, excecao_funcionamento)
     SELECT * FROM unnest($1::modalidade[], $2::timestamptz[], $3::timestamptz[], $4::boolean[])
     RETURNING id, modalidade, inicio, fim, capacidade, bloqueado`,
    [itens.map((i) => i.modalidade), itens.map((i) => i.inicio), itens.map((i) => i.fim), itens.map((i) => i.excecao_funcionamento)],
  );
  res.status(201).json(Array.isArray(lista) ? criados : criados[0]);
});

const dataDia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

/**
 * Abre de uma vez as aulas de pilates da grade e as avaliações da semana num período.
 * Pula feriados, o que já passou, o que já existe e o que não cabe no funcionamento.
 */
horariosRoutes.post('/abrir-periodo', somente('ADMIN'), async (req, res) => {
  const { de, ate, pilates, avaliacoes } = z.object({
    de: dataDia,
    ate: dataDia,
    pilates: z.boolean().default(true),
    avaliacoes: z.array(z.object({
      dia_semana: z.number().int().min(1).max(5),
      inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'),
      minutos: z.number().int().min(15).max(180),
    })).max(20).default([]),
  }).refine((d) => d.ate >= d.de, { message: 'A data final precisa ser depois da inicial' })
    .refine((d) => Date.parse(d.ate) - Date.parse(d.de) <= 120 * 86400000, { message: 'Abra no máximo 120 dias de cada vez' })
    .parse(req.body);

  res.status(201).json(await transacao(async (c) => {
    // GREATEST: nunca abre aulas em dias que já passaram
    const aulas = pilates
      ? (await c.query(
        'SELECT CASE WHEN $2::date >= current_date THEN fn_abrir_aulas_pilates(GREATEST($1::date, current_date), $2::date) ELSE 0 END AS n',
        [de, ate],
      )).rows[0].n as number
      : 0;
    const abertas = await c.query(
      `INSERT INTO horarios (modalidade, inicio, fim)
       SELECT 'AVALIACAO', x.inicio, x.fim
         FROM (SELECT d::date AS dia,
                      (d::date + g.inicio::time) AT TIME ZONE $3 AS inicio,
                      (d::date + g.inicio::time + make_interval(mins => g.minutos)) AT TIME ZONE $3 AS fim
                 FROM generate_series($1::date, $2::date, INTERVAL '1 day') d
                 JOIN unnest($4::int[], $5::text[], $6::int[]) AS g(dia_semana, inicio, minutos)
                   ON g.dia_semana = extract(isodow FROM d)) x
        WHERE x.inicio > now()
          AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.data = x.dia)
          AND fn_dentro_do_funcionamento(x.inicio, x.fim)
          AND fn_respeita_grade_pilates('AVALIACAO', x.inicio, x.fim)
       ON CONFLICT DO NOTHING`,
      [de, ate, config.timezone, avaliacoes.map((a) => a.dia_semana), avaliacoes.map((a) => a.inicio), avaliacoes.map((a) => a.minutos)],
    );
    return { aulas_abertas: aulas, avaliacoes_abertas: abertas.rowCount ?? 0 };
  }));
});

/** Bloquear ou desbloquear um horário. */
horariosRoutes.patch('/:id', somente('ADMIN'), async (req, res) => {
  const { bloqueado, capacidade } = z.object({
    bloqueado: z.boolean().optional(),
    // Só pilates: vagas desta aula neste dia (1 a 8)
    capacidade: z.number().int().min(1, 'Mínimo de 1 vaga').max(8, 'Máximo de 8 alunos por turma').optional(),
  }).refine((d) => d.bloqueado !== undefined || d.capacidade !== undefined, {
    message: 'Informe bloqueado e/ou capacidade',
  }).parse(req.body);

  if (capacidade !== undefined) {
    const h = await queryOne<{ modalidade: string }>('SELECT modalidade FROM horarios WHERE id = $1', [req.params.id]);
    if (!h) throw naoEncontrado('Horário');
    if (h.modalidade !== 'PILATES') throw new ErroHttp(400, 'Só a aula de pilates tem capacidade ajustável');
  }

  const horario = await queryOne(
    `UPDATE horarios SET bloqueado = COALESCE($2, bloqueado), capacidade = COALESCE($3, capacidade)
      WHERE id = $1
     RETURNING id, modalidade, inicio, fim, capacidade, bloqueado`,
    [req.params.id, bloqueado ?? null, capacidade ?? null],
  );
  if (!horario) throw naoEncontrado('Horário');
  res.json(horario);
});
