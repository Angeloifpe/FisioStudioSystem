import { useState } from "react";
import { Button, Carregando, Chip, ErroBox, Field, Vazio } from "../../componentes/basicos";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell } from "./AdminShell";
import { ListaRegistros } from "./PacienteDetalhePage";
import { RegistroModal } from "./modais/atendimento";
import { GET } from "../../servicos/api";
import { fmtDataBR, fmtRelativo } from "../../utils/datas";
import { tipoPorApi } from "./DocumentosPage";

/** Evoluções, termos e contratos salvos do paciente (tela Documentos). */
function DocumentosDoPaciente({ pid }) {
  const docs = useCarregar(() => GET(`/documentos?paciente_id=${pid}`), [pid]);
  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div className="secao-titulo"><h3>Documentos</h3><a className="btn-text" href={`#/admin/documentos?paciente=${pid}`}>Novo documento</a></div>
      <ErroBox erro={docs.erro} onTentar={docs.recarregar} />
      {docs.carregando && <Carregando />}
      {docs.dados && docs.dados.length === 0 && <Vazio>Nenhum documento salvo ainda.</Vazio>}
      {docs.dados && docs.dados.length > 0 && (
        <div className="lista-simples">
          {docs.dados.map((d) => (
            <a key={d.id} className="list-row" href={`#/admin/documentos?doc=${d.id}`}>
              <img src="img/documento.svg" width="36" height="36" alt="" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ fontSize: 14 }}>{tipoPorApi(d.tipo)?.nome || d.tipo}</strong>
                <p className="muted" style={{ fontSize: 13 }}>{fmtDataBR(d.data_documento)} · atualizado {fmtRelativo(d.atualizado_em)}</p>
              </div>
              <Chip color={d.status === "GERADO" ? "verde" : "cinza"}>{d.status === "GERADO" ? "Gerado" : "Rascunho"}</Chip>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Evolução (registros de atendimento) ----------
export function AdminEvolucaoPage({ query }) {
  const pacientes = useCarregar(() => GET("/pacientes"), []);
  const [pid, setPid] = useState(query.paciente || "");
  const registros = useCarregar(() => (pid ? GET(`/registros?paciente_id=${pid}`) : null), [pid]);
  const [modal, setModal] = useState(null);
  const p = (pacientes.dados || []).find((x) => x.id === pid);
  return (
    <AdminShell ativa="documentos">
      <div className="page-title"><div><a className="btn-text" href={pid ? `#/admin/documentos?paciente=${pid}` : "#/admin/documentos"} style={{ fontSize: 14 }}>‹ Documentos</a><h1>Histórico</h1><p className="page-desc">Registros de atendimento de cada paciente.</p></div>{p && <div className="actions"><Button size="sm" onClick={() => setModal("novo")}>Novo registro</Button></div>}</div>
      <div className="card card-sm" style={{ marginBottom: 18, maxWidth: 480 }}>
        <Field label="Paciente">
          <select value={pid} onChange={(e) => setPid(e.target.value)}>
            <option value="">Escolha um paciente…</option>
            {(pacientes.dados || []).map((x) => <option key={x.id} value={x.id}>{x.nome_completo}</option>)}
          </select>
        </Field>
      </div>
      {pid && (
        <div className="card">
          <div className="secao-titulo"><h3>{p?.nome_completo}</h3><a className="btn-text" href={`#/admin/pacientes/${pid}`}>Abrir ficha</a></div>
          <ErroBox erro={registros.erro} onTentar={registros.recarregar} />
          {registros.carregando && <Carregando />}
          {registros.dados && registros.dados.length === 0 && <Vazio>Nenhum registro ainda.</Vazio>}
          {registros.dados && <ListaRegistros registros={registros.dados} onEditar={(r) => setModal({ editar: r })} />}
        </div>
      )}
      {pid && <DocumentosDoPaciente pid={pid} />}
      {modal === "novo" && <RegistroModal pacienteId={pid} onClose={(r, ok) => { setModal(null); if (ok) registros.recarregar(); }} />}
      {modal?.editar && <RegistroModal pacienteId={pid} registro={modal.editar} onClose={(r, ok) => { setModal(null); if (ok) registros.recarregar(); }} />}
    </AdminShell>
  );
}
