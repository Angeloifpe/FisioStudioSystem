import { useState } from "react";
import { SeletorDia } from "../../componentes/agendamento";
import { Button, Carregando, Chip, ErroBox, ModChip, Vazio, PagamentoChip } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell } from "./AdminShell";

import { AgendarPeloAdminModal } from "./modais/agendamento";
import { RegistroModal } from "./modais/atendimento";
import { GET, POST, qs } from "../../servicos/api";
import { PARA, nomeAvaliacao } from "../../utils/constantes";
import { chaveDia, deChave, ehHoje, fmtDiaLongo, fmtHora } from "../../utils/datas";
import { primeiroNome } from "../../utils/formatos";

export function AdminAtendimentosPage({ query }) {
  const dia = query.data || chaveDia(new Date());
  const lista = useCarregar(() => GET(`/agendamentos${qs({ data: dia })}`), [dia]);
  const [modal, setModal] = useState(null); // {tipo, a}
  const [ocultarCancelados, setOcultarCancelados] = useState(true);
  const { toast } = useApp();
  const mudarDia = (d) => ir(`#/admin/atendimentos?data=${chaveDia(d)}`);
  const fechar = (r, ok) => { setModal(null); if (ok) lista.recarregar(); };
  const itens = (lista.dados || []).filter((a) => !ocultarCancelados || a.status !== "CANCELADO");
  // Agrupa por horário de início (a lista já vem em ordem de horário)
  const grupos = [];
  for (const a of itens) {
    const hora = fmtHora(a.inicio);
    let g = grupos[grupos.length - 1];
    if (!g || g.hora !== hora) { g = { hora, ate: fmtHora(a.fim), fim: new Date(a.fim), itens: [] }; grupos.push(g); }
    if (new Date(a.fim) > g.fim) { g.fim = new Date(a.fim); g.ate = fmtHora(a.fim); }
    g.itens.push(a);
  }

  async function pagar(a) {
    try { await POST(`/agendamentos/${a.id}/confirmar-pagamento`); toast(`Pagamento de ${primeiroNome(a.nome_completo)} registrado: horário agendado.`); lista.recarregar(); }
    catch (x) { toast(x.message, true); }
  }
  async function presenca(a, compareceu) {
    try { await POST(`/agendamentos/${a.id}/presenca`, { compareceu }); toast(compareceu ? `${primeiroNome(a.nome_completo)} compareceu: consulta realizada registrada.` : `Falta de ${primeiroNome(a.nome_completo)} registrada.`); lista.recarregar(); }
    catch (x) { toast(x.message, true); }
  }

  // Cor alternada linha a linha, contínua entre os horários
  const ordem = new Map(grupos.flatMap((g) => g.itens).map((a, i) => [a.id, i]));

  return (
    <AdminShell ativa="atendimentos">
      <div className="page-title">
        <div><h1>Atendimentos</h1><p className="page-desc">Atendimentos do dia: presença, falta, evolução, agendar, remarcar e cancelar.</p><p>{fmtDiaLongo(deChave(dia))}{ehHoje(deChave(dia)) ? " · hoje" : ""}</p></div>
        <div className="actions">
          <Button size="sm" onClick={() => setModal({ tipo: "agendar" })}>Agendar paciente manualmente</Button>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <SeletorDia dia={dia} onMudar={mudarDia} />
        <label className="checkbox-row" style={{ alignItems: "center" }}><input type="checkbox" checked={ocultarCancelados} onChange={(e) => setOcultarCancelados(e.target.checked)} /><span>Ocultar cancelados</span></label>
      </div>
      <div className="card atend-card">
        <ErroBox erro={lista.erro} onTentar={lista.recarregar} />
        {lista.carregando && <Carregando />}
        {lista.dados && itens.length === 0 && <Vazio>Nenhum atendimento neste dia.</Vazio>}
        {grupos.length > 0 && (
          <div className="atend-tabela">
            <div className="atend-cab" aria-hidden="true"><span>Horário</span><span>Paciente</span><span>Atendimento</span><span>Situação</span><span>Ações</span></div>
            {grupos.map((g) => (
              <div key={g.hora} className="hora-grupo atend-grupo">
                <div className="hora-rotulo">{g.hora}<span className="muted">até {g.ate}</span></div>
                <div className="hora-pacientes">
                  {g.itens.map((a) => <LinhaAtendimento key={a.id} a={a} alternada={ordem.get(a.id) % 2 === 1} setModal={setModal} presenca={presenca} pagar={pagar} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modal?.tipo === "registro" && (
        <RegistroModal pacienteId={modal.a.paciente_id} agendamento={modal.a} onClose={fechar}
          registro={modal.a.registro_id ? { id: modal.a.registro_id, data_atendimento: modal.a.registro_data, observacoes: modal.a.registro_observacoes } : undefined} />
      )}
      {modal?.tipo === "agendar" && <AgendarPeloAdminModal diaInicial={dia} onClose={fechar} />}
    </AdminShell>
  );
}

/**
 * Uma linha da tabela. Situação: só "Compareceu" ou "Faltou" (o que a clínica
 * marcou) ou "—". Ações: Compareceu, Faltou e Registrar evolução.
 */
function LinhaAtendimento({ a, alternada, setModal, presenca, pagar }) {
  const cancelado = a.status === "CANCELADO" || a.status === "CANCELAMENTO_SOLICITADO";
  const situacao = a.status === "REALIZADO" ? <Chip color="verde">Compareceu</Chip> : a.status === "FALTA" ? <Chip color="vermelho">Faltou</Chip> : <span className="muted">—</span>;
  return (
    <div className={`atend-linha ${cancelado ? "cancelada" : ""} ${alternada ? "alternada" : ""}`}>
      <div className="atend-paciente">
        <a href={`#/admin/pacientes/${a.paciente_id}`} className="hora-nome">{a.nome_completo}</a>
        {cancelado && <span className="muted" style={{ fontSize: 12 }}>Cancelado{a.motivo_cancelamento ? `: ${a.motivo_cancelamento}` : ""}</span>}
      </div>
      <div className="hora-tipo">
        {a.avaliacao_para ? <Chip color="amarelo">{nomeAvaliacao(a.avaliacao_para)}</Chip> : <ModChip mod={a.modalidade} experimental={a.experimental} />}<PagamentoChip a={a} />
        {a.reposicao_de && <Chip color="roxo">Remarcação</Chip>}
        {a.fixo_id && <Chip color="roxo">Fixo</Chip>}
      </div>
      <div className="hora-status">{situacao}</div>
      <div className="ag-acoes atend-acoes">
        {a.aguardando_pagamento && <Button size="sm" onClick={() => pagar(a)}>Registrar pagamento</Button>}
        {!cancelado && <>
          <Button size="sm" variant={a.status === "REALIZADO" ? "primary" : "outline"} aria-pressed={a.status === "REALIZADO"}
            onClick={() => a.status !== "REALIZADO" && presenca(a, true)}>Compareceu</Button>
          <Button size="sm" variant={a.status === "FALTA" ? "danger" : "danger-outline"} aria-pressed={a.status === "FALTA"}
            onClick={() => a.status !== "FALTA" && presenca(a, false)}>Faltou</Button>
          <Button size="sm" variant="text" onClick={() => setModal({ tipo: "registro", a })}>Registrar evolução</Button>
        </>}
      </div>
    </div>
  );
}
