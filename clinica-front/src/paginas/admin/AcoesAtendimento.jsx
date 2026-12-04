import { useState } from "react";
import { Button, Chip } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { RegistroModal } from "./modais/atendimento";
import { POST } from "../../servicos/api";
import { primeiroNome } from "../../utils/formatos";

// Ações de um atendimento, iguais em Atendimentos e no Painel ("Atendimentos de hoje").

const cancelado = (a) => a.status === "CANCELADO" || a.status === "CANCELAMENTO_SOLICITADO";

/** Status de presença das tabelas: Compareceu / Faltou (o resto, como no sistema). */
export function StatusAtendimento({ a }) {
  if (a.status === "REALIZADO") return <Chip color="verde">Compareceu</Chip>;
  if (a.status === "FALTA") return <Chip color="vermelho">Faltou</Chip>;
  return null;
}

/**
 * Presença e evolução: some o botão da presença já marcada (a clínica troca
 * Compareceu ↔ Faltou quando quiser) e "Registrar evolução" vira "Editar evolução".
 */
export function useAcoesAtendimento(recarregar) {
  const { toast } = useApp();
  const [evolucao, setEvolucao] = useState(null);
  async function presenca(a, compareceu) {
    try {
      await POST(`/agendamentos/${a.id}/presenca`, { compareceu });
      toast(compareceu ? `${primeiroNome(a.nome_completo)} compareceu: consulta realizada registrada.` : `Falta de ${primeiroNome(a.nome_completo)} registrada.`);
      recarregar();
    } catch (x) { toast(x.message, true); }
  }
  async function pagar(a) {
    try { await POST(`/agendamentos/${a.id}/confirmar-pagamento`); toast(`Pagamento de ${primeiroNome(a.nome_completo)} registrado: horário agendado.`); recarregar(); }
    catch (x) { toast(x.message, true); }
  }
  const acoes = (a) => (
    <div className="ag-acoes atend-acoes">
      {a.aguardando_pagamento && <Button size="sm" onClick={() => pagar(a)}>Registrar pagamento</Button>}
      {!cancelado(a) && <>
        {/* Ações discretas (não parecem chips de status): a cor só aparece ao passar o mouse */}
        {a.status !== "REALIZADO" && <button type="button" className="acao-presenca" title="Marcar que o paciente compareceu" onClick={() => presenca(a, true)}><span aria-hidden="true">✓</span>Compareceu</button>}
        {a.status !== "FALTA" && <button type="button" className="acao-presenca falta" title="Marcar que o paciente faltou" onClick={() => presenca(a, false)}><span aria-hidden="true">✕</span>Faltou</button>}
      </>}
    </div>
  );
  // Coluna Evolução: "Registrar evolução" ou o status "Evolução registrada" com "Editar"
  const evolucaoCol = (a) => (
    <div className="atend-evolucao">
      {a.registro_id
        ? <><Chip color="roxo">Evolução registrada</Chip><Button size="sm" variant="text" onClick={() => setEvolucao(a)}>Editar</Button></>
        : !cancelado(a) ? <Button size="sm" variant="text" onClick={() => setEvolucao(a)}>Registrar evolução</Button> : <span className="muted">—</span>}
    </div>
  );
  const modal = evolucao && (
    <RegistroModal pacienteId={evolucao.paciente_id} agendamento={evolucao}
      onClose={(r, ok) => { setEvolucao(null); if (ok) recarregar(); }}
      registro={evolucao.registro_id ? { id: evolucao.registro_id, data_atendimento: evolucao.registro_data, observacoes: evolucao.registro_observacoes } : undefined} />
  );
  return { acoes, evolucaoCol, modal };
}
