import { Redirecionar } from "../../componentes/Redirecionar";
import { ir, useApp } from "../../componentes/contexto";
import { EscolherHorario, useEnviar } from "./EscolherHorario";
import { PacienteShell } from "./PacienteShell";
import { POST } from "../../servicos/api";
import { fmtQuando } from "../../utils/datas";

// ---------- Aluno com horário flexível (não vem toda semana): marca aulas avulsas de pilates ----------
export function AulaPilatesPage() {
  const { me, toast } = useApp();
  const env = useEnviar();
  if (me && !(me.liberado_pilates && me.pilates_flexivel)) return <Redirecionar para="#/paciente" />;
  async function confirmar(h) {
    if (await env.enviar(() => POST("/agendamentos", { horario_id: h.id }))) { toast(`Aula marcada para ${fmtQuando(h.inicio)}.`); ir("#/paciente"); }
  }
  return (
    <PacienteShell ativa="inicio">
      <div className="page-title"><div><h1>Marcar aula de <span style={{ color: "var(--primaria)" }}>pilates</span></h1><p>Escolha o dia e o horário. Até 4 aulas por semana, uma por dia.</p></div></div>
      <EscolherHorario modalidade="PILATES" diasAFrente={30} onConfirmar={confirmar} textoBotao="Confirmar aula"
        resumo={[["Atendimento", "Aula de pilates"]]} enviando={env.enviando} erro={env.erro} />
    </PacienteShell>
  );
}
