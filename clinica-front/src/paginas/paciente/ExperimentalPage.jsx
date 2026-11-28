import { useState } from "react";
import { ir, useApp } from "../../componentes/contexto";
import { EscolherHorario, useEnviar } from "./EscolherHorario";
import { PacienteShell } from "./PacienteShell";
import { AVISO_SEM_DEVOLUCAO, PagamentoModal } from "./PagamentoModal";
import { POST } from "../../servicos/api";
import { fmtQuando } from "../../utils/datas";

export function ExperimentalPage() {
  const { recarregarMe, toast } = useApp();
  const env = useEnviar();
  const [pagamento, setPagamento] = useState(null);
  async function confirmar(h) {
    const ok = await env.enviar(() => POST("/agendamentos", { horario_id: h.id, experimental: true }));
    if (ok) setPagamento({ id: ok.id, nome: "Aula experimental de pilates", quando: fmtQuando(h.inicio) });
  }
  function fecharPagamento(gravou) {
    toast(`Aula experimental marcada para ${pagamento.quando}.`);
    if (!gravou) toast("Você pode escolher a forma de pagamento depois, no atendimento marcado.");
    setPagamento(null); recarregarMe(); ir("#/paciente");
  }
  return (
    <PacienteShell ativa="inicio">
      <div className="page-title">
        <div>
          <h1>Aula experimental de <span style={{ color: "var(--primaria)" }}>pilates</span></h1>
          <p>Conheça o pilates antes da avaliação. É uma aula por pessoa.</p>
        </div>
      </div>
      <EscolherHorario modalidade="PILATES" diasAFrente={30} onConfirmar={confirmar} textoBotao="Marcar aula experimental"
        resumo={[["Atendimento", "Aula experimental de pilates"]]} enviando={env.enviando} erro={env.erro} aviso={AVISO_SEM_DEVOLUCAO} />
      <PagamentoModal pagamento={pagamento} onClose={fecharPagamento} />
    </PacienteShell>
  );
}
