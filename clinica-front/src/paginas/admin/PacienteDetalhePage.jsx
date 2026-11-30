import { useState } from "react";
import { ModalAcao } from "../../componentes/Modal";
import { Button, Carregando, Chip, ErroBox, ModChip, SituacaoChip, StatusChip, Vazio, PagamentoChip } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell, QueixaResumo } from "./AdminShell";
import { AgendarPeloAdminModal } from "./modais/agendamento";
import { RegistroModal } from "./modais/atendimento";
import { EditarPacienteModal, FixarTurmaAdminModal, LiberarAvaliacaoModal, SituacaoModal } from "./modais/paciente";
import { DEL, GET, POST } from "../../servicos/api";
import { LIMITE_PILATES_SEMANA, PARA, nomeAvaliacao } from "../../utils/constantes";
import { DIA_SEMANA_API, chaveDia, fmtDataBR, fmtDiaCurto, fmtHora } from "../../utils/datas";
import { fmtCPF, fmtTel } from "../../utils/formatos";

export function AdminPacienteDetalhePage({ id }) {
  const det = useCarregar(async () => {
    const [p, hist, fixos] = await Promise.all([GET(`/pacientes/${id}`), GET(`/pacientes/${id}/historico`), GET(`/pilates/fixos?paciente_id=${id}`)]);
    return { p, hist, fixos };
  }, [id]);
  const { toast } = useApp();
  const [modal, setModal] = useState(null);
  const [aba, setAba] = useState("realizadas");
  const [confirmaExclusao, setConfirmaExclusao] = useState(false);
  const [editandoHorarios, setEditandoHorarios] = useState(false);
  // Filtros das listas (consultas, faltas, evolução): ordem e uma data específica
  const [ordem, setOrdem] = useState("recentes");
  const [dataFiltro, setDataFiltro] = useState("");
  const fechar = (r, ok) => { setModal(null); if (ok) det.recarregar(); };
  // Clínica recebeu o pagamento da aula experimental/avaliação: passa a "Agendado"
  async function registrarPagamento(a) {
    try { await POST(`/agendamentos/${a.id}/confirmar-pagamento`); toast("Pagamento registrado: horário agendado."); det.recarregar(); }
    catch (x) { toast(x.message, true); }
  }
  const d = det.dados;
  const p = d?.p;
  // Consultas realizadas = presença registrada (os próximos horários ficam no Pilates fixo)
  const filtrar = (lista, dataDe) => lista
    .filter((x) => !dataFiltro || dataDe(x) === dataFiltro)
    .sort((a, b) => (ordem === "recentes" ? -1 : 1) * (new Date(dataDe(a)) - new Date(dataDe(b)) || new Date(a.inicio || a.criado_em) - new Date(b.inicio || b.criado_em)));
  const doAgendamento = (a) => chaveDia(a.inicio);
  const realizadasTodas = (d?.hist.agendamentos || []).filter((a) => a.status === "REALIZADO");
  const faltasTodas = (d?.hist.agendamentos || []).filter((a) => a.status === "FALTA");
  const realizadas = filtrar(realizadasTodas, doAgendamento);
  const faltas = filtrar(faltasTodas, doAgendamento);
  const registros = filtrar(d?.hist.registros || [], (r) => String(r.data_atendimento).slice(0, 10));
  const vazioFiltro = (texto) => <Vazio>{dataFiltro ? `Nada em ${fmtDataBR(dataFiltro)}.` : texto}</Vazio>;
  const filtros = (
    <div className="ficha-filtros">
      <div className="tabs-sub" style={{ marginBottom: 0 }}>
        <button className={ordem === "recentes" ? "ativo" : ""} onClick={() => setOrdem("recentes")}>Mais recentes</button>
        <button className={ordem === "antigas" ? "ativo" : ""} onClick={() => setOrdem("antigas")}>Mais antigas</button>
      </div>
      <label className="ficha-filtro-data">
        <span>Data</span>
        <input type="date" value={dataFiltro} onChange={(e) => setDataFiltro(e.target.value)} />
        {dataFiltro && <button type="button" className="btn-text" onClick={() => setDataFiltro("")}>Limpar</button>}
      </label>
    </div>
  );
  // Horários fixos de pilates
  const agora = new Date();
  const horariosSemana = (d?.fixos || []).map((f) => ({ chave: f.id, dia: f.dia_semana, hora: f.hora, mod: "PILATES", fixo: f }))
    .sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora));
  // Primeiro atendimento de cada modalidade: aula experimental (pilates) e avaliação (fisioterapia)
  const ags = d?.hist.agendamentos || [];
  const avaliacaoDe = new Map((p?.avaliacoes || []).map((av) => [av.agendamento_id, av]));
  const ehParaPilates = (a) => a.experimental || (a.modalidade === "AVALIACAO" && ["PILATES", "AMBAS"].includes(a.avaliacao_para));
  const ehParaFisio = (a) => a.modalidade === "AVALIACAO" && ["FISIOTERAPIA", "AMBAS"].includes(a.avaliacao_para);
  const experimentais = ags.filter(ehParaPilates);
  const avaliacoesFisio = ags.filter(ehParaFisio);
  const avalFisioMarcada = avaliacoesFisio.filter((a) => a.status === "AGENDADO" && new Date(a.fim) > agora).sort((x, y) => new Date(x.inicio) - new Date(y.inicio))[0];
  const avalFisioPendente = !p?.liberado_fisioterapia && avaliacoesFisio.find((a) => a.status === "AGENDADO" && new Date(a.fim) <= agora && !avaliacaoDe.has(a.id));
  const sessoesFisio = ags.filter((a) => a.modalidade === "FISIOTERAPIA" && a.status === "AGENDADO" && new Date(a.inicio) > agora).sort((x, y) => new Date(x.inicio) - new Date(y.inicio));
  const evolucaoDe = new Map((d?.hist.registros || []).filter((r) => r.agendamento_id).map((r) => [r.agendamento_id, r]));

  return (
    <AdminShell ativa="pacientes">
      <button className="btn-text" style={{ marginBottom: 14 }} onClick={() => ir("#/admin/pacientes")}>‹ Voltar para pacientes</button>
      <ErroBox erro={det.erro} onTentar={det.recarregar} />
      {!d && det.carregando && <Carregando />}
      {p && <>
        <div className="page-title">
          <div>
            <h1 style={{ fontSize: 34 }}>{p.nome_completo}</h1>
            <div className="ag-tags" style={{ marginTop: 8 }}>
              <SituacaoChip situacao={p.situacao} />
              {p.liberado_pilates && <Chip color="roxo">Matriculado pilates</Chip>}
              {p.liberado_fisioterapia && <Chip color="azul">Matriculado fisioterapia</Chip>}
              {p.pilates_flexivel && <Chip color="lilas">Pilates flexível</Chip>}
              {p.nova_avaliacao_bloqueada && <Chip color="amarelo">{p.nova_avaliacao_pedida_em ? "Pediu nova avaliação" : "Nova avaliação bloqueada"}</Chip>}
            </div>
          </div>
          <div className="actions">
            <Button size="sm" onClick={() => setModal("agendar")}>Agendar</Button>
            <Button size="sm" variant="outline" onClick={() => setModal("registro")}>Registrar evolução</Button>
          </div>
        </div>
        <div className="cols ficha-cols">
          <div className="col ficha-principal" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="tabs-sub" style={{ marginBottom: 0 }}>
              {[["realizadas", `Consultas realizadas (${realizadasTodas.length})`], ["faltas", `Faltas (${faltasTodas.length})`], ["evolucao", `Evolução (${d.hist.registros.length})`], ["queixa", "Queixa inicial"], experimentais.length > 0 && ["experimental", `Aula experimental de pilates (${experimentais.length})`], avaliacoesFisio.length > 0 && ["avalfisio", `Avaliação de fisioterapia (${avaliacoesFisio.length})`], ["situacao", "Situação"]].filter(Boolean).map(([k, t]) => (
                <button key={k} className={aba === k ? "ativo" : ""} onClick={() => setAba(k)}>{t}</button>
              ))}
            </div>
            {aba === "realizadas" && (
              <div className="card">
                {filtros}
                {realizadas.length === 0 && vazioFiltro("Nenhuma consulta realizada ainda.")}
                {realizadas.map((a) => {
                  // Avaliação já tem o próprio registro (aba Avaliações): conta como registrada
                  const ev = evolucaoDe.get(a.id) || (a.modalidade === "AVALIACAO" && p.avaliacoes.length > 0);
                  return (
                    <div key={a.id} className="ag-item">
                      <div className="ag-hora">{fmtHora(a.inicio)}<div className="muted" style={{ fontSize: 12, fontWeight: 500 }}>{fmtDataBR(chaveDia(a.inicio))}</div></div>
                      <div className="ag-info">
                        <div className="ag-tags"><ModChip mod={a.modalidade} experimental={a.experimental} />{a.reposicao_de && <Chip color="roxo">Remarcação</Chip>}<StatusChip status={a.status} />{!ev && <Chip color="amarelo">Sem evolução</Chip>}</div>
                      </div>
                      {!ev && <Button size="sm" variant="text" onClick={() => setModal({ registrarDe: a })}>Registrar evolução</Button>}
                    </div>
                  );
                })}
              </div>
            )}
            {aba === "faltas" && (
              <div className="card">
                {filtros}
                {faltas.length === 0 && vazioFiltro("Nenhuma falta registrada.")}
                {faltas.map((a) => (
                  <div key={a.id} className="ag-item">
                    <div className="ag-hora">{fmtHora(a.inicio)}<div className="muted" style={{ fontSize: 12, fontWeight: 500 }}>{fmtDataBR(chaveDia(a.inicio))}</div></div>
                    <div className="ag-info">
                      <div className="ag-tags"><ModChip mod={a.modalidade} experimental={a.experimental} />{a.reposicao_de && <Chip color="roxo">Remarcação</Chip>}<Chip color="vermelho">Faltou</Chip></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {aba === "evolucao" && (
              <div className="card">
                <div className="secao-titulo"><h3>Evolução</h3><Button size="sm" variant="outline" onClick={() => setModal("registro")}>Novo registro</Button></div>
                {filtros}
                {registros.length === 0 && vazioFiltro("Nenhum registro ainda.")}
                <ListaRegistros registros={registros} onEditar={(r) => setModal({ editar: r })} />
              </div>
            )}
            {aba === "queixa" && (
              <div className="card">
                <QueixaResumo queixa={p.queixa?.queixa_principal} inicio={p.queixa?.inicio_sintomas} diagnostico={p.queixa?.diagnostico_clinico} semDiagnostico={p.queixa?.sem_diagnostico} />
                {p.queixa && <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>Atualizado em {fmtDiaCurto(p.queixa.atualizado_em)}.</p>}
              </div>
            )}
            {aba === "experimental" && <ListaPrimeiroAtendimento lista={experimentais} avaliacaoDe={avaliacaoDe} vazio="Nenhuma aula experimental de pilates." onPagar={registrarPagamento} />}
            {aba === "avalfisio" && <ListaPrimeiroAtendimento lista={avaliacoesFisio} avaliacaoDe={avaliacaoDe} vazio="Nenhuma avaliação de fisioterapia." onPagar={registrarPagamento} />}
            {aba === "situacao" && <SituacaoPaciente p={p} />}
          </div>
          <div className="col-side ficha-lateral" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {!p.liberado_pilates && !p.liberado_fisioterapia && !avalFisioMarcada && !avalFisioPendente && (
              <div className="card card-sm">
                <h3 style={{ fontSize: 20, marginBottom: 8 }}>Horários</h3>
                <p className="muted" style={{ fontSize: 14 }}>Paciente ainda não matriculado.</p>
              </div>
            )}
            {p.liberado_pilates && (
              <div className="card card-sm">
                <div className="secao-titulo" style={{ marginBottom: 10 }}>
                  <h3 style={{ fontSize: 20 }}>Horários fixos de pilates</h3>
                  <Button size="sm" variant="text" onClick={() => setEditandoHorarios((v) => !v)}>{editandoHorarios ? "Concluir" : "Editar"}</Button>
                </div>
                {horariosSemana.length === 0 && <p className="muted" style={{ fontSize: 14 }}>Nenhuma turma fixa.</p>}
                <div className="lista-simples">
                  {horariosSemana.map((h) => (
                    <div key={h.chave} className="list-row">
                      <span style={{ flex: 1, fontSize: 14 }}><strong>{DIA_SEMANA_API[h.dia]} às {h.hora}</strong></span>
                      {editandoHorarios && h.fixo && <><Button size="sm" variant="text" onClick={() => setModal({ trocar: h.fixo })}>Mudar</Button><Button size="sm" variant="text" onClick={() => setModal({ desfazer: h.fixo })}>Remover</Button></>}
                    </div>
                  ))}
                </div>
                {editandoHorarios && d.fixos.length < LIMITE_PILATES_SEMANA && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                    <Button size="sm" variant="outline" onClick={() => setModal("fixar")}>+ Turma de pilates</Button>
                    <p className="muted" style={{ fontSize: 12 }}>Até {LIMITE_PILATES_SEMANA} turmas fixas por semana, em dias diferentes.</p>
                  </div>
                )}
              </div>
            )}
            {p.liberado_fisioterapia ? (
              <div className="card card-sm">
                <div className="secao-titulo" style={{ marginBottom: 10 }}><h3 style={{ fontSize: 20 }}>Horários de fisioterapia</h3></div>
                {sessoesFisio.length === 0 && <p className="muted" style={{ fontSize: 14 }}>Nenhuma sessão marcada.</p>}
                <div className="lista-simples">
                  {sessoesFisio.slice(0, 6).map((a) => (
                    <div key={a.id} className="list-row"><span style={{ flex: 1, fontSize: 14 }}><strong>{fmtDiaCurto(a.inicio)}</strong> às {fmtHora(a.inicio)}</span></div>
                  ))}
                </div>
                <Button size="sm" variant="outline" style={{ marginTop: 10 }} onClick={() => setModal("agendar")}>+ Sessão de fisioterapia</Button>
              </div>
            ) : (avalFisioMarcada || avalFisioPendente) ? (
              <div className="card card-sm">
                <div className="secao-titulo" style={{ marginBottom: 10 }}><h3 style={{ fontSize: 20 }}>Avaliação de fisioterapia</h3></div>
                <div className="list-row" style={{ flexWrap: "wrap" }}>
                  <span style={{ flex: 1, fontSize: 14 }}><strong>{fmtDiaCurto((avalFisioMarcada || avalFisioPendente).inicio)}</strong> às {fmtHora((avalFisioMarcada || avalFisioPendente).inicio)}</span>
                  <ChipPrimeiro a={avalFisioMarcada || avalFisioPendente} av={avaliacaoDe.get((avalFisioMarcada || avalFisioPendente).id)} />
                  <PagamentoChip a={avalFisioMarcada || avalFisioPendente} />
                </div>
                {(avalFisioMarcada || avalFisioPendente).aguardando_pagamento && <Button size="sm" style={{ marginTop: 8 }} onClick={() => registrarPagamento(avalFisioMarcada || avalFisioPendente)}>Registrar pagamento</Button>}
                <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>Depois da avaliação, matricule o paciente na fisioterapia para marcar as sessões.</p>
              </div>
            ) : null}
            <div className="card card-sm ficha-acoes">
              <h3 style={{ fontSize: 20 }}>Ações</h3>
              {p.nova_avaliacao_bloqueada && <Button variant="outline" onClick={() => setModal("liberarAvaliacao")}>Liberar nova avaliação</Button>}
              <Button variant="outline" onClick={() => setModal("situacao")}>{p.situacao === "LIBERADO" ? "Mudar situação" : "Matricular paciente"}</Button>
              <Button variant="danger-outline" onClick={() => { setConfirmaExclusao(false); setModal("excluir"); }}>Excluir paciente</Button>
            </div>
            <div className="card card-sm">
              <div className="secao-titulo" style={{ marginBottom: 10 }}><h3 style={{ fontSize: 20 }}>Dados</h3><Button size="sm" variant="text" onClick={() => setModal("editar")}>Editar</Button></div>
              <dl className="kv">
                <dt>E-mail</dt><dd style={{ wordBreak: "break-all" }}>{p.email}</dd>
                <dt>Telefone</dt><dd>{fmtTel(p.telefone)}</dd>
                <dt>CPF</dt><dd>{fmtCPF(p.cpf)}</dd>
                <dt>Nascimento</dt><dd>{fmtDataBR(p.data_nascimento)}</dd>
                <dt>Endereço</dt><dd>{p.endereco || "—"}</dd>
                <dt>Sessão de fisio</dt><dd>{p.duracao_fisioterapia_min} min</dd>
              </dl>
            </div>
          </div>
        </div>

        {modal === "agendar" && <AgendarPeloAdminModal pacienteInicial={p} onClose={fechar} />}
        {modal === "registro" && <RegistroModal pacienteId={p.id} onClose={fechar} />}
        {modal?.editar && <RegistroModal pacienteId={p.id} registro={modal.editar} onClose={fechar} />}
        {modal === "editar" && <EditarPacienteModal p={p} onClose={fechar} />}
        {modal === "situacao" && <SituacaoModal p={p} onClose={fechar} />}
        {modal === "liberarAvaliacao" && <LiberarAvaliacaoModal p={p} onClose={fechar} />}
        {modal?.trocar && <FixarTurmaAdminModal p={p} trocar={modal.trocar} onClose={fechar} />}
        {modal === "fixar" && <FixarTurmaAdminModal p={p} onClose={fechar} />}
        {modal?.desfazer && (
          <ModalAcao open onClose={fechar} title="Remover turma fixa" subtitle={`${DIA_SEMANA_API[modal.desfazer.dia_semana]} às ${modal.desfazer.hora}`} textoBotao="Remover" variante="danger-outline"
            acao={() => DEL(`/pilates/fixos/${modal.desfazer.id}`)} sucesso={(r) => `Turma removida; ${r.aulas_canceladas} aula(s) futura(s) cancelada(s).`}>
            <p style={{ fontSize: 14 }}>As aulas futuras reservadas por esta turma serão canceladas e o paciente é avisado.</p>
          </ModalAcao>
        )}
        {modal?.registrarDe && <RegistroModal pacienteId={p.id} agendamento={{ ...modal.registrarDe, nome_completo: p.nome_completo }} onClose={fechar} />}
        {modal === "excluir" && (
          <ModalAcao open onClose={(r, ok) => { setModal(null); if (ok) { toast(`${p.nome_completo} foi excluído(a) do sistema.`); ir("#/admin/pacientes"); } }}
            title="Excluir paciente" subtitle={p.nome_completo} textoBotao="Excluir definitivamente" variante="danger-outline" desabilitar={!confirmaExclusao}
            acao={() => DEL(`/pacientes/${p.id}`)}>
            <div className="erro-box" style={{ display: "block" }}>
              <strong>Esta ação não tem volta.</strong> Serão apagados todos os dados de {p.nome_completo}: cadastro e login, agendamentos (inclusive os futuros), consultas realizadas, avaliações, evoluções, documentos, queixa inicial, turmas fixas de pilates e notificações.
            </div>
            <label className="checkbox-row"><input type="checkbox" checked={confirmaExclusao} onChange={(e) => setConfirmaExclusao(e.target.checked)} /><span>Entendo que todos os dados deste paciente serão apagados para sempre.</span></label>
          </ModalAcao>
        )}
      </>}
    </AdminShell>
  );
}

/**
 * Situação atual do paciente e o histórico: cadastro, avaliações (que matriculam
 * ou não) e as mudanças feitas pela clínica (matrícula direta, alta, interrupção).
 */
function SituacaoPaciente({ p }) {
  const eventos = [
    { quando: p.criado_em, titulo: "Cadastro", para: "AGUARDANDO_AVALIACAO" },
    ...p.avaliacoes.map((av) => ({
      quando: av.data_avaliacao,
      titulo: nomeAvaliacao(av.avaliacao_para),
      para: av.resultado === "LIBERADO" ? "LIBERADO" : "NAO_LIBERADO",
      texto: av.observacoes,
    })),
    ...p.mudancas_situacao.map((m) => ({
      quando: m.alterado_em,
      titulo: m.situacao_nova === "LIBERADO" ? "Matrícula pela clínica" : "Mudança pela clínica",
      de: m.situacao_anterior,
      para: m.situacao_nova,
      texto: m.motivo,
    })),
  ].sort((a, b) => new Date(b.quando) - new Date(a.quando));
  const desde = eventos.find((e) => e.para === p.situacao)?.quando;
  const modalidades = [p.liberado_pilates && "Pilates", p.liberado_fisioterapia && "Fisioterapia"].filter(Boolean);
  return (
    <div className="card">
      <div className="secao-titulo"><h3>Situação atual</h3></div>
      <div className="ag-tags" style={{ marginBottom: 6 }}>
        <SituacaoChip situacao={p.situacao} />
        {p.situacao === "LIBERADO" && modalidades.map((m) => <Chip key={m} color={m === "Pilates" ? "roxo" : "azul"}>{m}</Chip>)}
      </div>
      {desde && <p className="muted" style={{ fontSize: 14 }}>Desde {fmtDataBR(chaveDia(desde))}</p>}

      <h3 style={{ fontSize: 18, margin: "22px 0 4px" }}>Histórico</h3>
      <div className="lista-simples">
        {eventos.map((e, i) => (
          <div key={i} style={{ padding: "12px 0", fontSize: 14 }}>
            <div className="ag-tags">
              <span style={{ fontWeight: 600, minWidth: 90 }}>{fmtDataBR(chaveDia(e.quando))}</span>
              <span>{e.titulo}</span>
              {e.de && <><SituacaoChip situacao={e.de} /> →</>}
              <SituacaoChip situacao={e.para} />
            </div>
            {e.texto && <p className="muted" style={{ marginTop: 6 }}>{e.texto}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListaRegistros({ registros, onEditar }) {
  return (
    <div className="lista-simples">
      {registros.map((r) => (
        <div key={r.id} style={{ padding: "12px 0", display: "flex", gap: 12 }}>
          <div style={{ minWidth: 90, fontWeight: 600, fontSize: 14 }}>{fmtDataBR(r.data_atendimento)}</div>
          <p style={{ flex: 1, fontSize: 14, whiteSpace: "pre-wrap" }}>{r.observacoes || <span className="muted">Sem observações</span>}</p>
          {onEditar && <Button size="sm" variant="text" onClick={() => onEditar(r)}>Editar</Button>}
        </div>
      ))}
    </div>
  );
}

// Situação do primeiro atendimento (aula experimental ou avaliação); "Não realizada" fica sinalizada
function situacaoPrimeiro(a, av) {
  if (a.status === "CANCELADO") return ["Cancelada", "cinza"];
  if (a.aguardando_pagamento && new Date(a.fim) > new Date()) return ["Aguardando pagamento", "amarelo"];
  if (a.status === "FALTA") return ["Faltou", "vermelho"];
  if (av || a.status === "REALIZADO") return ["Realizada", "verde"];
  if (new Date(a.fim) > new Date()) return ["Agendada", "azul"];
  return ["Não realizada", "vermelho"];
}

function ChipPrimeiro({ a, av }) {
  const [t, cor] = situacaoPrimeiro(a, av);
  return <Chip color={cor}>{t}</Chip>;
}

function ListaPrimeiroAtendimento({ lista, avaliacaoDe, vazio, onPagar }) {
  const ordenada = [...lista].sort((x, y) => new Date(y.inicio) - new Date(x.inicio));
  return (
    <div className="card">
      {ordenada.length === 0 && <Vazio>{vazio}</Vazio>}
      {ordenada.map((a) => {
        const av = avaliacaoDe.get(a.id);
        return (
          <div key={a.id} className="ag-item">
            <div className="ag-hora">{fmtHora(a.inicio)}<div className="muted" style={{ fontSize: 12, fontWeight: 500 }}>{fmtDataBR(chaveDia(a.inicio))}</div></div>
            <div className="ag-info">
              <div className="ag-tags"><span style={{ fontWeight: 600 }}>{a.experimental ? "Aula experimental de pilates" : nomeAvaliacao(a.avaliacao_para)}</span><ChipPrimeiro a={a} av={av} /><PagamentoChip a={a} /></div>
              {av?.observacoes && <p style={{ fontSize: 14, marginTop: 6 }}>{av.observacoes}</p>}
            </div>
            {a.aguardando_pagamento && <Button size="sm" onClick={() => onPagar(a)}>Registrar pagamento</Button>}
          </div>
        );
      })}
    </div>
  );
}
