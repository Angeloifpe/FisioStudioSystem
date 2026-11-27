/**
 * Textos de demonstração: evoluções detalhadas (uma por consulta realizada) e
 * queixas iniciais. Usado por dados-demo.ts e completar-evolucoes-demo.ts.
 *
 * Cada evolução segue o que a Resolução COFFITO nº 414/2012 pede: como o
 * paciente chegou, o que foi feito (aparelhos, exercícios, séries e carga),
 * como respondeu e o plano para a próxima sessão.
 */

/** Gerador pseudo-aleatório com semente: o mesmo texto sai toda vez. */
function sorteador(semente: string) {
  let h = 2166136261;
  for (const ch of semente) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return <T,>(lista: T[]) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return lista[(h >>> 0) % lista.length];
  };
}

const CHEGADA = [
  'Paciente chegou sem queixas, com boa disposição e boa adesão às orientações domiciliares.',
  'Paciente chegou sem queixas álgicas; relatou boa noite de sono.',
  'Paciente relatou leve desconforto em região lombar ao acordar (EVA 2/10), que melhorou ao longo do dia.',
  'Paciente chegou com leve tensão em trapézio superior após um dia longo de trabalho no computador (EVA 2/10).',
  'Paciente chegou sem queixas e relatou que fez as caminhadas indicadas na semana.',
  'Paciente relatou rigidez matinal leve em coluna lombar, sem irradiação (EVA 1/10).',
];

const AQUECIMENTO = [
  'Aquecimento no Mat: respiração diafragmática com ativação de transverso do abdome (10 ciclos), dissociação de cintura pélvica e mobilidade de coluna em quatro apoios (gato/camelo, 2x8).',
  'Aquecimento no Mat: ponte de quadril articulada vértebra por vértebra (2x10), rolamento de coluna (roll down) com apoio na parede (2x6) e mobilidade de ombros com bastão.',
  'Aquecimento: alongamento ativo de cadeia posterior no Mat, circundução de quadril em decúbito dorsal (2x8 cada lado) e respiração lateral costal.',
];

const PRINCIPAL = [
  'Reformer: footwork em paralelo, V e calcanhares (2x10, molas vermelha + azul), bridging com pés na barra (2x8) e stomach massage sentada (2x8), mantendo pelve neutra.',
  'Cadillac: roll down com barra de molas (2x8), leg springs em decúbito dorsal — círculos e tesouras (2x10) e alongamento de isquiotibiais com mola leve.',
  'Chair: footwork em pé na cadeira com apoio (2x10), mountain climb assistido (2x6 cada perna) e pull-up de abdome sentada (2x8).',
  'Wall Unit: roll down com barra (2x8), braços em pé com molas leves para estabilização escapular (2x10) e agachamento com apoio na parede (2x10).',
  'Barrel: alongamento de cadeia anterior em extensão sobre o barril (3x30 s), abdominais oblíquos no Spine Corrector (2x8 cada lado) e mobilidade torácica.',
  'Reformer: série de braços em decúbito dorsal (puxada e abertura, 2x10, mola azul), side splits (2x8) e elephant (2x8) com controle de escápulas.',
  'Mat (solo): série de cinco (single leg stretch, double leg stretch, criss-cross, 2x8), prancha em antebraços (3x20 s) e side kick em decúbito lateral (2x10 cada lado).',
];

const FOCO = [
  'Boa ativação de core e controle da pelve neutra durante toda a sessão.',
  'Melhora da mobilidade de coluna torácica em relação à semana anterior.',
  'Progrediu a carga no reformer sem compensação lombar.',
  'Manteve as escápulas estáveis e o pescoço relaxado na maior parte dos exercícios, com poucos lembretes verbais.',
  'Coordenou bem a respiração com o movimento; executou as séries com boa qualidade.',
  'Ganho de amplitude no alongamento de isquiotibiais (alcançou a ponta dos pés na posição sentada).',
];

const SAIDA = [
  'Após a sessão, permaneceu sem queixas.',
  'Ao final, relatou alívio da tensão lombar e sensação de leveza.',
  'Ao final, relatou melhora da tensão cervical (EVA 0/10).',
  'Após a sessão, permaneceu sem queixas e sem dor ao sentar e levantar.',
];

const PLANO = [
  'Plano: manter frequência de 2x por semana, progredir mola no footwork e incluir exercícios em quatro apoios.',
  'Plano: progredir estabilização em cadeia fechada e manter os alongamentos de cadeia posterior em casa.',
  'Plano: introduzir exercícios unilaterais no reformer e reforçar a ergonomia no trabalho (pausas a cada 50 min).',
  'Plano: manter o programa atual e reavaliar flexibilidade e força de core em 4 semanas.',
];

/** Evolução detalhada de uma aula de pilates. */
export function evolucaoPilates(chave: string, observacaoCurta?: string): string {
  const s = sorteador(chave);
  return [
    s(CHEGADA),
    `Conduta: ${s(AQUECIMENTO)} ${s(PRINCIPAL)}`,
    observacaoCurta ? `${observacaoCurta.replace(/\.?$/, '.')} ${s(FOCO)}` : s(FOCO),
    s(SAIDA),
    s(PLANO),
  ].join('\n');
}

const CONDUTA_FISIO = [
  'Conduta: TENS convencional em região lombar (20 min), liberação miofascial de paravertebrais e quadrado lombar, mobilização articular grau II em L4-L5 e exercícios de estabilização segmentar (3x10).',
  'Conduta: crioterapia por 15 min, mobilização patelar, exercícios isométricos de quadríceps (3x10 de 6 s), ponte unilateral (3x8) e bicicleta ergométrica 10 min sem carga.',
  'Conduta: terapia manual em cervical (mobilização C3-C6), alongamento de trapézio e elevador da escápula (3x30 s) e fortalecimento de flexores profundos do pescoço (3x10).',
  'Conduta: ultrassom terapêutico 1 MHz em tendão (5 min), exercícios excêntricos (3x15), treino proprioceptivo em disco instável (3x30 s) e orientação de gelo após atividade.',
];

const RESPOSTA_FISIO = [
  'Boa tolerância aos exercícios, sem aumento de dor durante a conduta.',
  'Executou os exercícios com boa técnica; relatou fadiga muscular leve, esperada.',
  'Ganho de amplitude de movimento em relação à sessão anterior.',
];

/** Evolução detalhada de uma sessão de fisioterapia (a observação curta entra como o achado do dia). */
export function evolucaoFisioterapia(chave: string, observacaoCurta?: string): string {
  const s = sorteador(chave);
  return [
    s(CHEGADA),
    s(CONDUTA_FISIO),
    observacaoCurta ? `Achados: ${observacaoCurta.replace(/\.?$/, '.')} ${s(RESPOSTA_FISIO)}` : s(RESPOSTA_FISIO),
    s(SAIDA),
    'Plano: manter a conduta, progredir carga conforme tolerância e reforçar os exercícios domiciliares.',
  ].join('\n');
}

export function evolucaoDemo(modalidade: string, chave: string, observacaoCurta?: string): string {
  return modalidade === 'FISIOTERAPIA' ? evolucaoFisioterapia(chave, observacaoCurta) : evolucaoPilates(chave, observacaoCurta);
}

/** Queixa inicial de demonstração, a partir da observação da avaliação. */
export const QUEIXAS_DEMO: Record<string, { queixa: string; meses: number; diagnostico: string | null }> = {
  ana: {
    queixa: 'Dor na parte baixa das costas há cerca de 6 meses, pior quando passo muito tempo sentada no trabalho e ao acordar. Às vezes a dor vai para o glúteo direito, mas não desce para a perna. Melhora com caminhada leve e alongamento; piora ao carregar peso e ao ficar em pé parada.',
    meses: 6,
    diagnostico: 'Lombalgia mecânica inespecífica (ortopedista, raio-X sem alterações)',
  },
  beatriz: { queixa: 'Cansaço e falta de condicionamento; dores difusas nas costas no fim do dia por passar muito tempo sentada.', meses: 12, diagnostico: null },
  carlos: { queixa: 'Rigidez e dor no pescoço que aumentam no fim do expediente no computador; às vezes dor de cabeça na nuca.', meses: 8, diagnostico: 'Cervicalgia postural' },
  daniela: { queixa: 'Quero fortalecer os ossos e a musculatura; sinto fraqueza nas pernas ao subir escadas.', meses: 4, diagnostico: 'Osteopenia leve (densitometria)' },
  eduardo: { queixa: 'Dor lombar que às vezes desce para a perna esquerda, principalmente ao ficar muito tempo sentado dirigindo.', meses: 18, diagnostico: 'Hérnia de disco L4-L5 (ressonância)' },
};
