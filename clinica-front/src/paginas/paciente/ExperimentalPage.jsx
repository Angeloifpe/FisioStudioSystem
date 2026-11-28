import { useState } from "react";
import { ir, useApp } from "../../componentes/contexto";
import { EscolherHorario, useEnviar } from "./EscolherHorario";
import { PacienteShell } from "./PacienteShell";
import { AvisoSemDevolucao, PagamentoModal } from "./PagamentoModal";
import { POST } from "../../servicos/api";
import { fmtQuando } from "../../utils/datas";

export function ExperimentalPage() {
  const { recarregarMe, toast } = useApp();
  const env = useEnviar();
  const [pagamento, setPagamento] = useState(null);
  // Escolhido o horário, vem o pagamento; o horário só é gravado junto com a forma de pagamento
  function confirmar(h) {
    setPagamento({ experimental: true, nome: "Aula experimental de pilates", quando: fmtQuando(h.inicio), onConfirmar: (forma) => POST("/agendamentos", { horario_id: h.id, experimental: true, forma_pagamento: forma }) });
  }
  function fecharPagamento(r) {
    const p = pagamento;
    setPagamento(null);
    if (!r) return;
    toast(r.forma === "PIX" ? `Aula experimental agendada para ${p.quando}.` : `Aula experimental reservada para ${p.quando}: aguardando pagamento na clínica.`);
    recarregarMe(); ir("#/paciente");
  }
  return (
    <PacienteShell ativa="inicio">
      <div className="page-title">
        <div>
          <h1>Aula experimental de <span style={{ color: "var(--primaria)" }}>pilates</span></h1>
          <p>Conheça o pilates antes da avaliação. É uma aula por pessoa.</p>
        </div>
      </div>
      <AvisoSemDevolucao experimental style={{ marginBottom: 20 }} />
      <EscolherHorario modalidade="PILATES" diasAFrente={30} onConfirmar={confirmar} textoBotao="Continuar para o pagamento"
        resumo={[["Atendimento", "Aula experimental de pilates"]]} enviando={env.enviando} erro={env.erro} />
      <PagamentoModal pagamento={pagamento} onClose={fecharPagamento} />
    </PacienteShell>
  );
}
