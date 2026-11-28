// ===========================================================================
// Rótulos das regras do back
// ===========================================================================
export const MOD = { AVALIACAO: "Avaliação", FISIOTERAPIA: "Fisioterapia", PILATES: "Pilates" };

export const MOD_COR = { AVALIACAO: "amarelo", FISIOTERAPIA: "azul", PILATES: "roxo" };

export const PARA = { PILATES: "pilates", FISIOTERAPIA: "fisioterapia", AMBAS: "pilates e fisioterapia" };
/** Primeiro atendimento: pilates é aula experimental; só a fisioterapia tem avaliação. */
export const NOME_AVALIACAO = { PILATES: "Aula experimental de pilates", FISIOTERAPIA: "Avaliação de fisioterapia", AMBAS: "Aula experimental de pilates e avaliação de fisioterapia" };
export const nomeAvaliacao = (para) => NOME_AVALIACAO[para] || "Avaliação";

export const STATUS = {
  AGENDADO: ["Agendado", "cinza"],
  CANCELAMENTO_SOLICITADO: ["Cancelamento pedido", "amarelo"],
  CANCELADO: ["Cancelado", "vermelho"],
  REALIZADO: ["Realizado", "verde"],
  FALTA: ["Falta", "vermelho"],
};

/** Máximo de aulas (e de turmas fixas) de pilates por semana por aluno; a regra está no banco (024). */
export const LIMITE_PILATES_SEMANA = 4;

/** Quem assina os documentos (evolução, termos, contratos). */
export const PROFISSIONAL = {
  nome: "Dra. Amária Emanuelle L. Calado",
  cargo: "Fisioterapeuta",
  crefito: "CREFITO 244191F",
  cidade: "Sanharó/PE",
};

export const SITUACAO = {
  AGUARDANDO_AVALIACAO: ["Aguardando avaliação", "lilas"],
  LIBERADO: ["Matriculado", "verde"],
  NAO_LIBERADO: ["Não matriculado(a)", "vermelho"],
  ALTA: ["Alta", "cinza"],
  INTERROMPIDO: ["Interrompido", "vermelho"],
};

/** Forma de pagamento escolhida pelo paciente (aula experimental e avaliação). */
export const PAGAMENTO_ESCOLHIDO = { NA_CLINICA: "Paga na clínica", PIX: "Pix" };
