/**
 * Preenche a agenda futura com pacientes de demonstração (*@demo.clinica), para
 * a agenda não ficar vazia numa apresentação. Tudo passa pelas regras do banco
 * (matrícula, turma fixa, validação de agendamento); ninguém recebe notificação.
 *
 *   - Pilates: alunos novos matriculados com 2 ou 3 turmas fixas, sempre nas
 *     turmas mais vazias, até ~65% das vagas das aulas abertas
 *   - Fisioterapia: pacientes novos matriculados ocupando ~75% dos horários livres
 *   - Avaliação: pacientes novos aguardando avaliação (com queixa) em ~metade
 *     dos horários livres
 *
 * Pode rodar mais de uma vez (só completa o que falta). Remove com
 * limpar-dados-demo.bat, como o resto dos dados de demonstração.
 *
 *   npx tsx src/scripts/preencher-agenda-demo.ts
 */
import type { PoolClient } from 'pg';
import { pool } from '../db';
import { gerarHashSenha } from '../senha';

const DOMINIO = '@demo.clinica';
const META_PILATES = 0.65;
const META_FISIO = 0.75;
const META_AVALIACAO = 0.5;

const NOMES = [
  'Adriana Souza', 'Alessandra Rocha', 'Aline Ferreira', 'Amanda Ribeiro', 'Ana Paula Moura', 'Bianca Freitas',
  'Camila Andrade', 'Carolina Batista', 'Cecília Nunes', 'Cláudia Araújo', 'Débora Pinheiro', 'Elaine Carvalho',
  'Fabiana Lima', 'Flávia Gomes', 'Gabriela Moraes', 'Giovana Teles', 'Isabela Correia', 'Jéssica Rezende',
  'Karina Lopes', 'Lúcia Vieira', 'Mariana Brito', 'Michele Cavalcanti', 'Patrícia Melo', 'Priscila Farias',
  'Raquel Barbosa', 'Renata Siqueira', 'Roberta Dias', 'Sílvia Mendes', 'Tatiana Queiroz', 'Vanessa Leal',
  'André Albuquerque', 'Bruno Medeiros', 'Daniel Tavares', 'Felipe Coutinho', 'Gabriel Pacheco', 'Henrique Lins',
  'João Pedro Arruda', 'Leonardo Sales', 'Lucas Cunha', 'Mateus Galvão', 'Paulo Henrique Vasconcelos', 'Rafael Bezerra',
  'Ricardo Prado', 'Rodrigo Maciel', 'Thiago Nogueira', 'Vinícius Camargo', 'Wagner Pessoa', 'Yuri Fontes',
];

const QUEIXAS = [
  ['Dor no ombro direito ao levantar o braço, principalmente para pentear o cabelo.', 'PILATES'],
  ['Dor no joelho ao subir escadas e ao agachar, depois que comecei a correr.', 'FISIOTERAPIA'],
  ['Dor nas costas no fim do dia, de tanto ficar sentado no trabalho.', 'PILATES'],
  ['Torci o tornozelo jogando futebol e ainda sinto dor ao caminhar.', 'FISIOTERAPIA'],
  ['Quero melhorar a postura e o condicionamento; sinto o corpo travado.', 'PILATES'],
  ['Dor no punho e formigamento nos dedos ao digitar.', 'FISIOTERAPIA'],
  ['Dor no pescoço e dor de cabeça na nuca no fim do expediente.', 'PILATES'],
  ['Pós-operatório de joelho (menisco), liberado pelo ortopedista para reabilitação.', 'FISIOTERAPIA'],
  ['Gestante de 5 meses, quero exercícios seguros para aliviar a lombar.', 'PILATES'],
  ['Dor no calcanhar ao pisar de manhã, piora depois de ficar muito em pé.', 'FISIOTERAPIA'],
] as const;

const slug = (nome: string) => nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');

async function main() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const admin = (await c.query(`SELECT id FROM usuarios WHERE papel = 'ADMIN' ORDER BY criado_em LIMIT 1`)).rows[0]?.id;
    if (!admin) throw new Error('Nenhuma conta da clínica encontrada');
    const hash = await gerarHashSenha('demo123');
    let seq = (await c.query(`SELECT count(*)::int n FROM pacientes`)).rows[0].n + 100;
    let proximoNome = 0;

    /** Cria (ou reaproveita) um paciente demo novo. */
    async function novoPaciente(): Promise<string> {
      for (;;) {
        const nome = NOMES[proximoNome % NOMES.length] + (proximoNome >= NOMES.length ? ` ${Math.floor(proximoNome / NOMES.length) + 1}` : '');
        proximoNome++;
        const email = `${slug(nome)}${DOMINIO}`;
        const existe = await c.query(`SELECT 1 FROM usuarios WHERE email = $1`, [email]);
        if (existe.rowCount) continue;
        seq++;
        const u = await c.query(`INSERT INTO usuarios (email, senha_hash, papel) VALUES ($1, $2, 'PACIENTE') RETURNING id`, [email, hash]);
        const nasc = `19${60 + (seq % 40)}-${String((seq % 12) + 1).padStart(2, '0')}-${String((seq % 27) + 1).padStart(2, '0')}`;
        const p = await c.query(
          `INSERT INTO pacientes (usuario_id, nome_completo, cpf, data_nascimento, telefone, endereco)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [u.rows[0].id, nome, String(80000000000 + seq * 7907), nasc, `8199${String(700000 + seq).slice(-6)}`, 'Sanharó/PE'],
        );
        return p.rows[0].id as string;
      }
    }

    async function tentar(sql: string, params: unknown[]): Promise<boolean> {
      await c.query('SAVEPOINT t');
      try { await c.query(sql, params); await c.query('RELEASE SAVEPOINT t'); return true; }
      catch { await c.query('ROLLBACK TO SAVEPOINT t'); return false; }
    }

    // ---------------- Pilates ----------------
    const ocupacaoPilates = async () => (await c.query(
      `SELECT sum(h.capacidade)::int vagas,
              sum((SELECT count(*) FROM agendamentos a WHERE a.horario_id = h.id AND a.status <> 'CANCELADO'))::int ocupadas
         FROM horarios h WHERE h.modalidade = 'PILATES' AND h.inicio > now() AND NOT h.cancelado AND NOT h.bloqueado`)).rows[0];
    const turmas = (await c.query(`SELECT dia_semana, to_char(inicio, 'HH24:MI') hora FROM pilates_grade WHERE dia_semana BETWEEN 1 AND 5`)).rows as { dia_semana: number; hora: string }[];
    let alunosNovos = 0;
    for (let i = 0; i < 80; i++) {
      const o = await ocupacaoPilates();
      if (!o.vagas || o.ocupadas / o.vagas >= META_PILATES) break;
      const pac = await novoPaciente();
      await c.query(`SELECT fn_matricular_paciente($1, TRUE, FALSE, 'Matrícula de demonstração', $2)`, [pac, admin]);
      // Turmas mais vazias primeiro, uma por dia da semana
      const lotacao = (await c.query(
        `SELECT g.dia_semana, to_char(g.inicio, 'HH24:MI') hora, count(f.id)::int fixos
           FROM pilates_grade g LEFT JOIN pilates_fixos f ON f.ativo AND f.dia_semana = g.dia_semana AND f.hora = g.inicio
          GROUP BY 1, 2 ORDER BY 3, random()`)).rows as { dia_semana: number; hora: string; fixos: number }[];
      const quantas = 2 + (i % 3 === 0 ? 1 : 0);
      const dias = new Set<number>();
      for (const t of lotacao) {
        if (dias.size >= quantas) break;
        if (dias.has(t.dia_semana) || t.fixos >= 7 || !turmas.some((x) => x.dia_semana === t.dia_semana && x.hora === t.hora)) continue;
        if (await tentar(`SELECT fn_fixar_pilates($1, $2::smallint, $3::time)`, [pac, t.dia_semana, t.hora])) dias.add(t.dia_semana);
      }
      alunosNovos++;
    }

    // ---------------- Fisioterapia ----------------
    const livresFisio = (await c.query(
      `SELECT h.id FROM horarios h
        WHERE h.modalidade = 'FISIOTERAPIA' AND h.inicio > now() AND NOT h.cancelado AND NOT h.bloqueado
          AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.horario_id = h.id AND a.status <> 'CANCELADO')
        ORDER BY h.inicio`)).rows.map((r) => r.id as string);
    const totalFisio = (await c.query(`SELECT count(*)::int n FROM horarios WHERE modalidade = 'FISIOTERAPIA' AND inicio > now() AND NOT cancelado AND NOT bloqueado`)).rows[0].n;
    const ocupadosFisio = totalFisio - livresFisio.length;
    const aMarcarFisio = Math.max(0, Math.round(totalFisio * META_FISIO) - ocupadosFisio);
    const pacientesFisio: string[] = [];
    for (let i = 0; i < Math.max(1, Math.ceil(aMarcarFisio / 4)); i++) {
      const pac = await novoPaciente();
      await c.query(`SELECT fn_matricular_paciente($1, FALSE, TRUE, 'Matrícula de demonstração', $2)`, [pac, admin]);
      pacientesFisio.push(pac);
    }
    let fisioMarcadas = 0;
    const passo = livresFisio.length / Math.max(1, aMarcarFisio);
    for (let i = 0; i < aMarcarFisio && fisioMarcadas < aMarcarFisio; i++) {
      const h = livresFisio[Math.floor(i * passo)];
      for (let k = 0; k < pacientesFisio.length; k++) {
        const pac = pacientesFisio[(i + k) % pacientesFisio.length];
        if (await tentar(`INSERT INTO agendamentos (paciente_id, horario_id) VALUES ($1, $2)`, [pac, h])) { fisioMarcadas++; break; }
      }
    }

    // ---------------- Avaliação ----------------
    const livresAval = (await c.query(
      `SELECT h.id FROM horarios h
        WHERE h.modalidade = 'AVALIACAO' AND h.inicio > now() AND NOT h.cancelado AND NOT h.bloqueado
          AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.horario_id = h.id AND a.status <> 'CANCELADO')
        ORDER BY h.inicio`)).rows.map((r) => r.id as string);
    const totalAval = (await c.query(`SELECT count(*)::int n FROM horarios WHERE modalidade = 'AVALIACAO' AND inicio > now() AND NOT cancelado AND NOT bloqueado`)).rows[0].n;
    const aMarcarAval = Math.max(0, Math.round(totalAval * META_AVALIACAO) - (totalAval - livresAval.length));
    let avalMarcadas = 0;
    const passoAval = livresAval.length / Math.max(1, aMarcarAval);
    for (let i = 0; i < aMarcarAval; i++) {
      const [queixa, para] = QUEIXAS[i % QUEIXAS.length];
      const pac = await novoPaciente();
      await c.query(`SELECT fn_salvar_queixa($1, $2, (current_date - make_interval(months => $3))::date, NULL, TRUE)`, [pac, queixa, 1 + (i % 6)]);
      if (await tentar(`INSERT INTO agendamentos (paciente_id, horario_id, avaliacao_para) VALUES ($1, $2, $3)`, [pac, livresAval[Math.floor(i * passoAval)], para])) avalMarcadas++;
    }

    await c.query('COMMIT');
    const o = await ocupacaoPilates();
    console.log(`Pilates: ${alunosNovos} aluno(s) novo(s); ocupação ${Math.round((100 * o.ocupadas) / o.vagas)}% (${o.ocupadas}/${o.vagas}).`);
    console.log(`Fisioterapia: ${fisioMarcadas} sessão(ões) marcada(s) para ${pacientesFisio.length} paciente(s) novo(s).`);
    console.log(`Avaliação: ${avalMarcadas} avaliação(ões) marcada(s).`);
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
