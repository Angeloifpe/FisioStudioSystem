import { useState } from "react";
import { SeletorDia } from "../../componentes/agendamento";
import { Button, Carregando, Chip, ErroBox, ModChip } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { ModalAcao } from "../../componentes/Modal";
import { AdminShell } from "./AdminShell";
import { AbrirHorariosModal, FeriadosModal, FuncionamentoModal, NovoHorarioModal, VagasModal } from "./modais/agenda";
import { CancelarDiaModal } from "./modais/atendimento";
import { GET, PATCH, POST, qs } from "../../servicos/api";
import { DOW_LONGO, addDias, chaveDia, deChave, ehHoje, fmtDataBR, fmtHora, isoLocal, segundaDaSemana, semanaPadrao } from "../../utils/datas";

// ---------- Agenda ----------
export function AdminAgendaPage({ query }) {
  const seg = query.semana ? segundaDaSemana(deChave(query.semana)) : semanaPadrao();
  const semanaK = chaveDia(seg);
  const dados = useCarregar(async () => {
    const [horarios, feriados, cancelamentos] = await Promise.all([
      GET(`/horarios${qs({ de: isoLocal(seg), ate: isoLocal(addDias(seg, 6)) })}`),
      GET(`/feriados${qs({ de: semanaK, ate: chaveDia(addDias(seg, 6)) })}`),
      GET(`/agendamentos/cancelamentos-dia${qs({ de: semanaK, ate: chaveDia(addDias(seg, 6)) })}`),
    ]);
    return { horarios, feriados, cancelamentos };
  }, [semanaK]);
  const [modal, setModal] = useState(null);
  const { toast } = useApp();
  const fechar = (r, ok) => { setModal(null); if (ok) dados.recarregar(); };
  const mudar = (d) => ir(`#/admin/agenda?semana=${chaveDia(segundaDaSemana(d))}`);
  const filtro = query.mod === "AVALIACAO" ? "" : query.mod || "";

  async function bloquear(h) {
    try { await PATCH(`/horarios/${h.id}`, { bloqueado: !h.bloqueado }); toast(h.bloqueado ? "Horário desbloqueado." : "Horário bloqueado: ninguém agenda nele."); dados.recarregar(); }
    catch (x) { toast(x.message, true); }
  }

  const dias = [0, 1, 2, 3, 4].map((i) => addDias(seg, i));
  return (
    <AdminShell ativa="agenda">
      <div className="page-title">
        <div><h1>Agenda</h1><p className="page-desc">Horários e vagas da semana. Abra horários, ajuste funcionamento e feriados, cancele um dia.</p><p>Semana de {fmtDataBR(semanaK)} a {fmtDataBR(chaveDia(addDias(seg, 4)))}</p></div>
        <div className="actions">
          <Button variant="outline" size="sm" onClick={() => setModal("funcionamento")}>Funcionamento</Button>
          <Button variant="outline" size="sm" onClick={() => setModal("feriados")}>Feriados</Button>
          <Button variant="outline" size="sm" onClick={() => setModal("abrir")}>Abrir horários</Button>
          <Button size="sm" onClick={() => setModal("novo")}>Novo horário</Button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "space-between", marginBottom: 16 }}>
        <SeletorDia dia={semanaK} onMudar={mudar} passo={7} />
        <select className="select-inline" value={filtro} onChange={(e) => ir(`#/admin/agenda?semana=${semanaK}${e.target.value ? `&mod=${e.target.value}` : ""}`)}>
          <option value="">Todas as modalidades</option><option value="FISIOTERAPIA">Fisioterapia</option><option value="PILATES">Pilates</option>
        </select>
      </div>
      <ErroBox erro={dados.erro} onTentar={dados.recarregar} />
      {!dados.dados && dados.carregando && <Carregando />}
      {dados.dados && (
        <div className="card agenda-card">
          <div className="table-wrap">
            <table className="agenda-tabela">
              <thead>
                <tr><th>Horário</th><th>Atendimento</th><th>Ocupação</th><th>Situação</th><th className="col-acoes">Ações</th></tr>
              </thead>
              {dias.map((d) => {
                const k = chaveDia(d);
                const fer = dados.dados.feriados.find((f) => f.data === k);
                const cancelamentoDia = dados.dados.cancelamentos.find((c) => c.data === k);
                // Só a agenda fixa (pilates e fisioterapia): avaliação e aula experimental são encaixes temporários
                const hs = dados.dados.horarios.filter((h) => chaveDia(h.inicio) === k && h.modalidade !== "AVALIACAO" && (!filtro || h.modalidade === filtro)).sort((a, b) => new Date(a.inicio) - new Date(b.inicio));
                return (
                  <tbody key={k} className={ehHoje(d) ? "dia-hoje" : ""}>
                    <tr className="dia-linha">
                      <td colSpan={5}>
                        <span className="dia-nome">{DOW_LONGO[d.getDay()]}</span>
                        <span className="dia-data">{fmtDataBR(k)}</span>
                        {ehHoje(d) && <Chip color="roxo">hoje</Chip>}
                        {fer && <Chip color="amarelo">Feriado: {fer.nome}</Chip>}
                        {cancelamentoDia && <Chip color="vermelho">Dia cancelado</Chip>}
                        <span className="dia-total">{hs.length} horário{hs.length === 1 ? "" : "s"}</span>
                        <span className="dia-ver">
                          {cancelamentoDia
                            ? <button className="btn-text dia-desfazer" onClick={() => setModal({ desfazer: cancelamentoDia })}>Desfazer cancelamento</button>
                            : hs.length > 0 && <button className="btn-text dia-cancelar" onClick={() => setModal({ cancelarDia: k })}>Cancelar o dia</button>}
                          <button className="btn-text" onClick={() => ir(`#/admin/atendimentos?data=${k}`)}>Ver atendimentos</button>
                        </span>
                      </td>
                    </tr>
                    {hs.length === 0 && <tr className="vazio-linha"><td colSpan={5}>{fer ? "Clínica fechada neste dia." : "Nenhum horário aberto."}</td></tr>}
                    {hs.map((h) => {
                      const ocup = h.capacidade - h.vagas_restantes;
                      const lotado = h.vagas_restantes <= 0;
                      const pct = h.capacidade ? Math.round((ocup / h.capacidade) * 100) : 0;
                      return (
                        <tr key={h.id} className={`horario-tr ${h.bloqueado ? "bloqueado" : ""}`}>
                          <td data-label="Horário" className="td-hora"><strong>{fmtHora(h.inicio)}</strong><span className="muted"> – {fmtHora(h.fim)}</span></td>
                          <td data-label="Atendimento"><ModChip mod={h.modalidade} /></td>
                          <td data-label="Ocupação">
                            {h.capacidade > 1
                              ? <div className="ocup"><div className="progress-track"><div className="progress-fill" style={{ width: `${pct}%`, background: lotado ? "#b44a4a" : undefined }} /></div><span>{ocup}/{h.capacidade}</span></div>
                              : <span>{ocup ? "1/1" : "0/1"}</span>}
                          </td>
                          <td data-label="Situação">
                            {h.bloqueado ? <Chip color="cinza">Bloqueado</Chip> : lotado ? <Chip color="vermelho">{h.capacidade > 1 ? "Lotado" : "Ocupado"}</Chip> : <Chip color="verde">{h.capacidade > 1 ? `${h.vagas_restantes} vaga${h.vagas_restantes === 1 ? "" : "s"}` : "Livre"}</Chip>}
                          </td>
                          <td data-label="Ações" className="col-acoes">
                            <div className="acoes-linha">
                              {h.modalidade === "PILATES" && <button className="btn-text" onClick={() => setModal({ vagas: h })}>Vagas</button>}
                              <button className="btn-text" onClick={() => bloquear(h)}>{h.bloqueado ? "Desbloquear" : "Bloquear"}</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
        </div>
      )}
      {modal === "novo" && <NovoHorarioModal open onClose={fechar} diaInicial={semanaK} />}
      {modal === "abrir" && <AbrirHorariosModal onClose={fechar} />}
      {modal === "feriados" && <FeriadosModal onClose={(r, ok) => { setModal(null); dados.recarregar(); }} />}
      {modal === "funcionamento" && <FuncionamentoModal onClose={() => setModal(null)} />}
      {modal?.cancelarDia && <CancelarDiaModal dia={modal.cancelarDia} onClose={fechar} />}
      {modal?.desfazer && (
        <ModalAcao open onClose={fechar} title="Desfazer cancelamento do dia" subtitle={`${fmtDataBR(modal.desfazer.data)} · motivo: ${modal.desfazer.motivo}`} textoBotao="Desfazer cancelamento"
          acao={() => POST(`/agendamentos/cancelamentos-dia/${modal.desfazer.id}/desfazer`)}
          sucesso={(r) => `Cancelamento desfeito: ${r.restaurados} atendimento(s) de volta${r.nao_restaurados ? `, ${r.nao_restaurados} não voltaram (remarcação já usada ou horário ocupado)` : ""}. Os pacientes foram avisados.`}>
          <p style={{ fontSize: 14 }}>Os {modal.desfazer.agendamentos} atendimento(s) cancelados voltam para a agenda, os horários bloqueados pelo cancelamento são liberados e cada paciente recebe um aviso.</p>
          <p className="muted" style={{ fontSize: 13 }}>Quem já usou a remarcação liberada, ou cujo horário foi ocupado nesse meio tempo, não volta.</p>
        </ModalAcao>
      )}
      {modal?.vagas && <VagasModal h={modal.vagas} onClose={fechar} />}
    </AdminShell>
  );
}
