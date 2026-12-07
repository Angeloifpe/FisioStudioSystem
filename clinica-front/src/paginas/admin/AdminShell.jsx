import { Icon } from "../../componentes/Icon";
import { Chip } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { AppBar, NavInferior } from "../../componentes/navegacao";
import { fmtDataBR } from "../../utils/datas";

// ===========================================================================
// Área da clínica (ADMIN)
// ===========================================================================
export const ABAS_ADMIN = [
  { key: "painel", label: "Painel", href: "#/admin", icon: <Icon.Home /> },
  { key: "atendimentos", label: "Atendimentos", curto: "Atendim.", href: "#/admin/atendimentos", icon: <Icon.Clock /> },
  { key: "pedidos", label: "Pedidos", href: "#/admin/pedidos", icon: <Icon.Inbox /> },
  { key: "pacientes", label: "Pacientes", href: "#/admin/pacientes", icon: <Icon.User /> },
  { key: "agenda", label: "Agenda", href: "#/admin/agenda", icon: <Icon.Calendar /> },
  // Documentos (evolução, contratos e termos); no Figma a aba se chama "Evolução" na web e "Docs" no celular
  { key: "documentos", label: "Evolução", curto: "Docs", href: "#/admin/documentos", icon: <Icon.Doc /> },
];

export function AdminShell({ ativa, children }) {
  const { me } = useApp();
  const nome = me?.nome_completo || "Clínica";
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "var(--tela-h)" }}>
      <AppBar nome={nome} tabs={ABAS_ADMIN} ativa={ativa} notificacoes />
      <div className="page-content container" style={{ flex: 1 }}>{children}</div>
      <NavInferior itens={ABAS_ADMIN} ativa={ativa} />
    </div>
  );
}

/** Marca de um cancelamento do paciente: dentro ou fora do prazo. */

export function ChipPrazo({ a }) {
  if (a.status !== "CANCELADO" || a.cancelado_fora_do_prazo == null) return null;
  if (a.reposicao_liberada) return <Chip color="verde">Remarcação liberada</Chip>;
  if (a.experimental || a.modalidade === "AVALIACAO") return a.remarcado ? <Chip color="verde">Remarcado</Chip> : <Chip color="cinza">Sem devolução</Chip>;
  // Fisioterapia cancelada sempre conta como sessão feita: o chip não diria nada novo
  if (a.modalidade === "FISIOTERAPIA") return null;
  if (!a.cancelado_fora_do_prazo) return <Chip color="verde">No prazo</Chip>;
  return <Chip color="vermelho">Aula dada</Chip>;
}

export function QueixaResumo({ queixa, inicio, diagnostico, semDiagnostico, compacto }) {
  if (!queixa) return <span className="muted" style={{ fontSize: 13 }}>Ainda não preencheu “Sobre a queixa”.</span>;
  return (
    <div className={`queixa-box ${compacto ? "compacto" : ""}`}>
      <p><strong>Queixa:</strong> {queixa}</p>
      <p><strong>Início dos sintomas:</strong> {fmtDataBR(inicio)}</p>
      <p><strong>Diagnóstico:</strong> {diagnostico ? diagnostico : semDiagnostico ? "Ainda não tem diagnóstico" : "Não informado"}</p>
    </div>
  );
}
