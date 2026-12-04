import { useState } from "react";
import { Button, Carregando, Chip, ErroBox, ModChip, StatusChip, Vazio, PagamentoChip } from "../../componentes/basicos";
import { ir } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell, ChipPrazo } from "./AdminShell";
import { NovoHorarioModal } from "./modais/agenda";
import { StatusAtendimento, useAcoesAtendimento } from "./AcoesAtendimento";
import { GET, qs } from "../../servicos/api";
import { PARA, nomeAvaliacao } from "../../utils/constantes";
import { chaveDia, fmtDiaLongo, fmtHora, segundaDaSemana } from "../../utils/datas";

// ---------- Painel ----------
export function AdminPainelPage() {
  const hojeK = chaveDia(new Date());
  const dados = useCarregar(async () => {
    const [atend, avalFisio, experimentais, recentes] = await Promise.all([
      GET(`/agendamentos${qs({ data: hojeK })}`),
      GET("/agendamentos/primeiros-atendimentos?tipo=AVALIACAO_FISIO"),
      GET("/agendamentos/primeiros-atendimentos?tipo=EXPERIMENTAL"),
      GET("/agendamentos/cancelamentos-recentes?dias=7"),
    ]);
    // Só os pedidos feitos nesta semana, a partir de segunda (mesma divisão da tela Pedidos)
    const segundaK = chaveDia(segundaDaSemana(new Date()));
    const daSemana = recentes.filter((c) => chaveDia(c.cancelamento_solicitado_em) >= segundaK);
    const remarcacoes = daSemana.filter((c) => c.remarcado && c.novo_inicio);
    const cancelados = daSemana.filter((c) => !(c.remarcado && c.novo_inicio));
    // Pacientes aguardando o primeiro atendimento e quantos ainda não pagaram
    const resumo = (l) => ({ pacientes: new Set(l.map((a) => a.paciente_id)).size, naoPagos: l.filter((a) => a.aguardando_pagamento).length });
    return { atend, aguardandoFisio: resumo(avalFisio), aguardandoExp: resumo(experimentais), cancelados, remarcacoes };
  }, []);
  const [novoHorario, setNovoHorario] = useState(false);
  const { acoes, evolucaoCol, modal: modalEvolucao } = useAcoesAtendimento(dados.recarregar);
  const d = dados.dados;
  const atendAtivos = d ? d.atend.filter((a) => a.status !== "CANCELADO") : [];
  const realizados = atendAtivos.filter((a) => a.status === "REALIZADO").length;
  const remarcados = d ? d.remarcacoes.length : 0;
  // Agrupa por horário: cada horário lista os pacientes, o tipo de atendimento e o status
  const porHorario = [];
  for (const a of [...atendAtivos].sort((x, y) => new Date(x.inicio) - new Date(y.inicio))) {
    const k = fmtHora(a.inicio);
    let g = porHorario[porHorario.length - 1];
    if (!g || g.hora !== k) { g = { hora: k, fim: fmtHora(a.fim), itens: [] }; porHorario.push(g); }
    g.itens.push(a);
  }

  // Cor alternada linha a linha, contínua entre os horários
  const ordem = new Map(porHorario.flatMap((g) => g.itens).map((a, i) => [a.id, i]));

  return (
    <AdminShell ativa="painel">
      <div className="page-title">
        <div><h1>Painel</h1><p className="page-desc">Resumo do dia e das pendências da clínica. Toque num card para ver a lista.</p><p>{fmtDiaLongo(new Date())} · {atendAtivos.length} atendimento{atendAtivos.length === 1 ? "" : "s"} hoje</p></div>
        <div className="actions">
          <Button variant="outline" size="sm" onClick={() => ir("#/admin/agenda")}>Ver agenda</Button>
          <Button size="sm" onClick={() => setNovoHorario(true)}>Novo horário</Button>
        </div>
      </div>
      <ErroBox erro={dados.erro} onTentar={dados.recarregar} />
      {!d && dados.carregando && <Carregando />}
      {d && <>
        <div className="metrics-row" style={{ marginBottom: 24 }}>
          <Metrica cor="var(--primaria)" rotulo="Atendimentos hoje" valor={atendAtivos.length} extra={`${realizados} já realizado${realizados === 1 ? "" : "s"}`} href="#/admin/atendimentos" />
          <Metrica cor="#3f7fa8" rotulo="Aguardando avaliação de fisioterapia" valor={d.aguardandoFisio.pacientes} extra={situacaoPagamento(d.aguardandoFisio)} href="#/admin/pacientes?filtro=AVAL_FISIO" />
          <Metrica cor="#c98a2f" rotulo="Aguardando aula experimental" valor={d.aguardandoExp.pacientes} extra={situacaoPagamento(d.aguardandoExp)} href="#/admin/pacientes?filtro=EXPERIMENTAL" />
          <Metrica cor="#c98a2f" rotulo="Cancelamentos desta semana" valor={d.cancelados.length} extra={`${d.cancelados.filter((c) => c.cancelado_fora_do_prazo).length} contam como dados`} href="#/admin/pedidos" />
          <Metrica cor="#6b3a5c" rotulo="Remarcações desta semana" valor={remarcados} extra={remarcados === 1 ? "remarcada" : "remarcadas"} href="#/admin/pedidos" />
        </div>
        <div className="secao-titulo painel-titulo"><h3>Atendimentos de hoje</h3><a className="btn-text" href="#/admin/atendimentos">Abrir atendimentos</a></div>
        <div className="painel-card" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {porHorario.length === 0 && <div className="painel-vazio"><Vazio>Nenhum atendimento hoje.</Vazio></div>}
          {porHorario.length > 0 && <div className="tabela-horarios tabela-painel">
            <div className="hora-grupo tabela-cabecalho">
              <div className="hora-rotulo">Horário</div>
              <div className="hora-pacientes"><div className="hora-linha"><span>Paciente</span><span>Atendimento</span><span>Status</span><span>Evolução</span><span>Ações</span></div></div>
            </div>
            {porHorario.map((g) => (
              <div key={g.hora} className="hora-grupo">
                <div className="hora-rotulo">{g.hora}<span className="muted">até {g.fim}</span></div>
                <div className="hora-pacientes">
                  {g.itens.map((a) => (
                    <div key={a.id} className={`hora-linha ${ordem.get(a.id) % 2 ? "alternada" : ""}`}>
                      <a className="hora-nome" href={`#/admin/pacientes/${a.paciente_id}`}>{a.nome_completo}</a>
                      <span className="hora-tipo">{a.avaliacao_para ? <Chip color="amarelo">{nomeAvaliacao(a.avaliacao_para)}</Chip> : <ModChip mod={a.modalidade} experimental={a.experimental} />}<PagamentoChip a={a} /></span>
                      <span className="hora-status">{a.status === "REALIZADO" || a.status === "FALTA" ? <StatusAtendimento a={a} /> : <StatusChip status={a.status} aguardandoPagamento={a.aguardando_pagamento} />}<ChipPrazo a={a} /></span>
                      {evolucaoCol(a)}
                      {acoes(a)}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>}
        </div>
      </>}
      {modalEvolucao}
      <NovoHorarioModal open={novoHorario} onClose={(r, ok) => { setNovoHorario(false); if (ok) dados.recarregar(); }} />
    </AdminShell>
  );
}

/** Pagamento dos primeiros atendimentos; sem ninguém aguardando, não mostra nada. */
function situacaoPagamento({ pacientes, naoPagos }) {
  if (!pacientes) return "";
  return naoPagos ? `${naoPagos} não pago${naoPagos === 1 ? "" : "s"}` : "todos pagos";
}

export function Metrica({ cor, rotulo, valor, extra, href }) {
  const conteudo = <>
    <div className="metric-label"><span style={{ background: cor, width: 8, height: 8, borderRadius: 4, display: "inline-block" }} />{rotulo}</div>
    <div className="metric-value"><strong>{valor}</strong><span>{extra}</span></div>
  </>;
  return href ? <a href={href} className="metric-card metric-link">{conteudo}</a> : <div className="metric-card">{conteudo}</div>;
}
