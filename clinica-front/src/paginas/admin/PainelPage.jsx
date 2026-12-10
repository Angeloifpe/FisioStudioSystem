import { useEffect, useRef } from "react";
import { Carregando, ErroBox } from "../../componentes/basicos";
import { ir } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell } from "./AdminShell";
import { AtendimentosDia } from "./AtendimentosDia";
import { PedidosPainel } from "./TabelasPedidos";
import { PrimeirosPainel } from "./PacientesPage";
import { GET, qs } from "../../servicos/api";
import { chaveDia, segundaDaSemana } from "../../utils/datas";

// ---------- Painel ----------
// Os cards resumem o dia e escolhem o que aparece embaixo: os atendimentos de um dia
// (padrão), as avaliações e aulas experimentais marcadas, os cancelamentos ou as remarcações.
const VISOES = ["atendimentos", "avaliacao", "experimental", "cancelamentos", "remarcacoes"];

export function AdminPainelPage({ query = {} }) {
  const hojeK = chaveDia(new Date());
  const ver = VISOES.includes(query.ver) ? query.ver : "atendimentos";
  const dia = query.data || hojeK;
  const dados = useCarregar(async () => {
    const [atend, avalFisio, experimentais, recentes] = await Promise.all([
      GET(`/agendamentos${qs({ data: hojeK })}`),
      GET("/agendamentos/primeiros-atendimentos?tipo=AVALIACAO_FISIO"),
      GET("/agendamentos/primeiros-atendimentos?tipo=EXPERIMENTAL"),
      GET("/agendamentos/cancelamentos-recentes?dias=7"),
    ]);
    // Só os pedidos feitos nesta semana, a partir de segunda
    const segundaK = chaveDia(segundaDaSemana(new Date()));
    const daSemana = recentes.filter((c) => chaveDia(c.cancelamento_solicitado_em) >= segundaK);
    const remarcacoes = daSemana.filter((c) => c.remarcado && c.novo_inicio);
    const cancelados = daSemana.filter((c) => !(c.remarcado && c.novo_inicio));
    // Pacientes aguardando o primeiro atendimento e quantos ainda não pagaram
    const resumo = (l) => ({ pacientes: new Set(l.map((a) => a.paciente_id)).size, naoPagos: l.filter((a) => a.aguardando_pagamento).length });
    return { atend, aguardandoFisio: resumo(avalFisio), aguardandoExp: resumo(experimentais), cancelados, remarcacoes };
  }, []);
  const d = dados.dados;
  const atendAtivos = d ? d.atend.filter((a) => a.status !== "CANCELADO") : [];
  const realizados = atendAtivos.filter((a) => a.status === "REALIZADO").length;
  const remarcados = d ? d.remarcacoes.length : 0;
  // Celular/tablet: ao tocar num card, a tela desce até a tabela escolhida
  const primeiraVez = useRef(true);
  useEffect(() => {
    if (primeiraVez.current) { primeiraVez.current = false; return; }
    if (window.innerWidth <= 900) document.querySelector(".painel-vista")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [ver]);
  const abrir = (v, extra = "") => ir(`#/admin${v === "atendimentos" && !extra ? "" : `?ver=${v}${extra}`}`);

  return (
    <AdminShell ativa="painel">
      <ErroBox erro={dados.erro} onTentar={dados.recarregar} />
      {!d && dados.carregando && <Carregando />}
      {d && (
        <div className="metrics-row painel-cards" role="tablist" aria-label="O que mostrar">
          <Metrica ativo={ver === "atendimentos"} onClick={() => abrir("atendimentos")} cor="var(--primaria)" rotulo="Atendimentos hoje" valor={atendAtivos.length} extra={`${realizados} já realizado${realizados === 1 ? "" : "s"}`} />
          <Metrica ativo={ver === "avaliacao"} onClick={() => abrir("avaliacao")} cor="#3f7fa8" rotulo="Aguardando avaliação de fisioterapia" valor={d.aguardandoFisio.pacientes} extra={situacaoPagamento(d.aguardandoFisio)} />
          <Metrica ativo={ver === "experimental"} onClick={() => abrir("experimental")} cor="#c98a2f" rotulo="Aguardando aula experimental" valor={d.aguardandoExp.pacientes} extra={situacaoPagamento(d.aguardandoExp)} />
          <Metrica ativo={ver === "cancelamentos"} onClick={() => abrir("cancelamentos")} cor="#c98a2f" rotulo="Cancelamentos desta semana" valor={d.cancelados.length} extra={`${d.cancelados.filter((c) => c.cancelado_fora_do_prazo).length} contam como dados`} />
          <Metrica ativo={ver === "remarcacoes"} onClick={() => abrir("remarcacoes")} cor="#6b3a5c" rotulo="Remarcações desta semana" valor={remarcados} extra={remarcados === 1 ? "remarcada" : "remarcadas"} />
        </div>
      )}
      <div className="painel-vista">
        {ver === "atendimentos" && <AtendimentosDia dia={dia} onMudarDia={(x) => abrir("atendimentos", chaveDia(x) === hojeK ? "" : `&data=${chaveDia(x)}`)} onMudou={dados.recarregar} />}
        {(ver === "avaliacao" || ver === "experimental") && <PrimeirosPainel experimental={ver === "experimental"} onMudou={dados.recarregar} />}
        {(ver === "cancelamentos" || ver === "remarcacoes") && <PedidosPainel key={ver} tipo={ver} onMudou={dados.recarregar} />}
      </div>
    </AdminShell>
  );
}

/** Pagamento dos primeiros atendimentos; sem ninguém aguardando, não mostra nada. */
function situacaoPagamento({ pacientes, naoPagos }) {
  if (!pacientes) return "";
  return naoPagos ? `${naoPagos} não pago${naoPagos === 1 ? "" : "s"}` : "todos pagos";
}

export function Metrica({ cor, rotulo, valor, extra, href, onClick, ativo }) {
  const conteudo = <>
    <div className="metric-label"><span style={{ background: cor, width: 8, height: 8, borderRadius: 4, display: "inline-block" }} />{rotulo}</div>
    <div className="metric-value"><strong>{valor}</strong><span>{extra}</span></div>
  </>;
  if (onClick) return <button type="button" role="tab" aria-selected={!!ativo} className={`metric-card metric-link ${ativo ? "ativo" : ""}`} onClick={onClick}>{conteudo}</button>;
  return href ? <a href={href} className="metric-card metric-link">{conteudo}</a> : <div className="metric-card">{conteudo}</div>;
}
