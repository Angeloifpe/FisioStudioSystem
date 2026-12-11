import { useState } from "react";
import { Button, Chip } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { RegistroModal } from "./modais/atendimento";
import { POST } from "../../servicos/api";
import { primeiroNome } from "../../utils/formatos";

// Colunas Status e Evolução da tabela de atendimentos do Painel.

const cancelado = (a) => a.status === "CANCELADO" || a.status === "CANCELAMENTO_SOLICITADO";

/** Status de presença: Compareceu / Faltou. */
export function StatusAtendimento({ a }) {
  if (a.status === "REALIZADO") return <Chip color="verde">Compareceu</Chip>;
  if (a.status === "FALTA") return <Chip color="vermelho">Faltou</Chip>;
  return null;
}

/**
 * Status: "Registrar presença" abre as opções Compareceu e Faltou; depois de marcada,
 * mostra a presença com "Alterar" (a clínica troca quando quiser).
 * Evolução: "Registrar evolução" ou "Evolução registrada" com "Editar".
 */
export function useAcoesAtendimento(recarregar) {
  const { toast } = useApp();
  const [evolucao, setEvolucao] = useState(null);
  const [escolhendo, setEscolhendo] = useState(null); // id do atendimento com as opções abertas
  const [salvando, setSalvando] = useState(null);
  async function presenca(a, compareceu) {
    setSalvando(a.id);
    try {
      await POST(`/agendamentos/${a.id}/presenca`, { compareceu });
      toast(compareceu ? `${primeiroNome(a.nome_completo)} compareceu: consulta realizada registrada.` : `Falta de ${primeiroNome(a.nome_completo)} registrada.`);
      setEscolhendo(null);
      recarregar();
    } catch (x) { toast(x.message, true); } finally { setSalvando(null); }
  }
  async function pagar(a) {
    try { await POST(`/agendamentos/${a.id}/confirmar-pagamento`); toast(`Pagamento de ${primeiroNome(a.nome_completo)} registrado: horário agendado.`); recarregar(); }
    catch (x) { toast(x.message, true); }
  }
  const statusCol = (a) => {
    if (cancelado(a)) return <div className="hora-status"><span className="muted">—</span></div>;
    const marcado = a.status === "REALIZADO" || a.status === "FALTA";
    return (
      <div className="hora-status atend-status">
        {escolhendo === a.id ? (
          <div className="presenca-opcoes" role="group" aria-label="Registrar presença">
            {a.status !== "REALIZADO" && <button type="button" className="acao-presenca" disabled={salvando === a.id} onClick={() => presenca(a, true)}><span aria-hidden="true">✓</span>Compareceu</button>}
            {a.status !== "FALTA" && <button type="button" className="acao-presenca falta" disabled={salvando === a.id} onClick={() => presenca(a, false)}><span aria-hidden="true">✕</span>Faltou</button>}
            <Button size="sm" variant="text" onClick={() => setEscolhendo(null)}>Voltar</Button>
          </div>
        ) : marcado ? (
          <><StatusAtendimento a={a} /><Button size="sm" variant="text" onClick={() => setEscolhendo(a.id)}>Alterar</Button></>
        ) : (
          <Button size="sm" variant="text" onClick={() => setEscolhendo(a.id)}>Registrar presença</Button>
        )}
        {a.aguardando_pagamento && <Button size="sm" variant="text" onClick={() => pagar(a)}>Registrar pagamento</Button>}
      </div>
    );
  };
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
  return { statusCol, evolucaoCol, modal };
}
