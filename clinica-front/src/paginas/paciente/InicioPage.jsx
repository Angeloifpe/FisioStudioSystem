import { useState, useEffect, useRef } from "react";
import { Icon } from "../../componentes/Icon";
import { Button, Carregando, Chip, ErroBox, ModChip, Vazio } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AcoesAtendimentoPaciente, ChipConfirmacao, ItemAtendimento } from "./ItemAtendimento";
import { HorariosFixosCard } from "./HorariosFixosCard";
import { SeletorDia } from "../../componentes/agendamento";
import { PacienteShell, PassosPaciente, chipPaciente } from "./PacienteShell";
import { cap, regrasPaciente, textoPrazo } from "./regras";
import { GET, POST } from "../../servicos/api";
import { MOTIVO_SEM_PAGAMENTO, PARA } from "../../utils/constantes";
import { DIA_SEMANA_API, addDias, chaveDia, fmtDataBR, fmtDiaCurto, fmtDiaLongo, fmtHora, fmtQuando, segundaDaSemana } from "../../utils/datas";
import { primeiroNome } from "../../utils/formatos";

// ---------- Início ----------
export function PacienteInicioPage({ query }) {
  const { me, recarregarMe, toast } = useApp();
  const meus = useCarregar(() => GET("/agendamentos/meus"), []);
  const repos = useCarregar(() => GET("/agendamentos/reposicoes-disponiveis"), []);
  const fixos = useCarregar(() => (me?.liberado_pilates ? GET("/pilates/fixos") : []), [me?.liberado_pilates]);
  const cfg = useCarregar(() => GET("/pilates/config").catch(() => null), []);
  const [pedindo, setPedindo] = useState(false);
  const [semana, setSemana] = useState(() => segundaDaSemana(new Date()));
  // Com remarcações disponíveis, a página leva o paciente até elas (uma vez, ao abrir)
  const temRemarcacoes = !!(repos.dados && repos.dados.length);
  const refRemarcacoes = useRef(null);
  const jaRolou = useRef(false);
  const tudoCarregado = !!(meus.dados && !cfg.carregando && (!me?.liberado_pilates || fixos.dados));
  useEffect(() => {
    if (!temRemarcacoes || !tudoCarregado || jaRolou.current || !refRemarcacoes.current) return;
    jaRolou.current = true;
    const fim = () => document.scrollingElement.scrollHeight;
    setTimeout(() => window.scrollTo({ top: fim(), behavior: "smooth" }), 400);
    // Se a rolagem suave for interrompida no meio, completa até o fim
    setTimeout(() => window.scrollTo(0, fim()), 1300);
  }, [temRemarcacoes, tudoCarregado]);
  const r = regrasPaciente(me, meus.dados);
  const recarregar = () => { meus.recarregar(); repos.recarregar(); fixos.recarregar(); recarregarMe(); };

  async function pedirNovaAvaliacao() {
    setPedindo(true);
    try { await POST("/auth/pedir-nova-avaliacao"); toast("Pedido enviado. A clínica vai liberar a nova avaliação."); recarregarMe(); }
    catch (x) { toast(x.message, true); } finally { setPedindo(false); }
  }

  // Cancelados por falta de pagamento (últimos 30 dias), se ainda não marcou outro do mesmo tipo
  const limiteAviso = Date.now() - 30 * 24 * 3600 * 1000;
  const semPagamento = (meus.dados || []).filter((a) => a.status === "CANCELADO" && a.motivo_cancelamento === MOTIVO_SEM_PAGAMENTO && new Date(a.inicio).getTime() > limiteAviso)
    .filter((a) => !r.ativos.some((x) => (a.experimental ? x.experimental : x.modalidade === "AVALIACAO" && x.avaliacao_para === a.avaliacao_para)))
    .filter((a, i, l) => l.findIndex((y) => y.experimental === a.experimental) === i);
  // Aulas experimentais de pilates marcadas (primeiro atendimento do pilates)
  const expMarcadas = r.ativos.filter((a) => a.experimental);
  // "Próximo passo" conforme a situação e as liberações
  let passo = null;
  if (me && meus.dados) {
    // Pilates começa pela aula experimental; fisioterapia, pela avaliação
    const avaliaveis = ["FISIOTERAPIA"].filter(r.podeAvaliar);
    const irAvaliar = (m) => ir(me.queixa_registrada ? `#/paciente/avaliacao?para=${m}` : `#/paciente/queixa?proximo=avaliacao&para=${m}`);
    if (me.situacao === "ALTA") passo = { cor: "cinza", titulo: "Você recebeu alta", texto: "Se precisar voltar, fale com a clínica para reabrir seu cadastro." };
    else if (me.situacao === "INTERROMPIDO") passo = { cor: "vermelho", titulo: "Tratamento interrompido", texto: "Fale com a clínica para voltar." };
    else if (me.nova_avaliacao_bloqueada) passo = {
      cor: "vermelho", titulo: "Não matriculado(a) na última avaliação",
      texto: me.nova_avaliacao_pedida_em
        ? `Você pediu uma nova avaliação em ${fmtDiaCurto(me.nova_avaliacao_pedida_em)}. Quando a clínica liberar, você recebe um aviso.`
        : "Para fazer uma nova avaliação, peça à clínica. Ela libera e você marca pelo app.",
      botoes: me.nova_avaliacao_pedida_em ? [] : [<Button key="n" carregando={pedindo} onClick={pedirNovaAvaliacao}>Pedir nova avaliação</Button>],
    };
    else if ((r.avaliacoesAtivas.length || expMarcadas.length) && !me.liberado_pilates && !me.liberado_fisioterapia) passo = {
      cor: "verde", rotulo: null,
      titulo: r.avaliacoesAtivas.length && expMarcadas.length ? "Sua aula experimental e sua avaliação estão marcadas"
        : expMarcadas.length ? "Sua aula experimental está marcada" : "Sua avaliação está marcada",
      texto: "Compareça no horário. Se precisar cancelar, o valor da aula experimental e da avaliação não é estornado. Após a avaliação, você será alocada(o) em um horário fixo.",
      botoes: [
        ...avaliaveis.map((m) => <Button key={m} variant="outline" size="sm" onClick={() => irAvaliar(m)}>Marcar também avaliação de {PARA[m]}</Button>),
        r.podeExperimental && <Button key="e" size="sm" variant="outline" onClick={() => ir("#/paciente/experimental")}>Marcar também aula experimental de pilates</Button>,
      ].filter(Boolean),
    };
    else if (!me.liberado_pilates && !me.liberado_fisioterapia) passo = {
      cor: "amarelo", titulo: "Próximo passo: marcar seu primeiro atendimento",
      texto: (me.queixa_registrada ? "" : "Antes, conte à profissional sobre a sua queixa. ") + "Para o pilates, marque uma aula experimental; para a fisioterapia, uma avaliação. Você só agenda a modalidade em que for matriculado(a).",
      botoes: [
        r.podeExperimental && <Button key="e" size="sm" onClick={() => ir("#/paciente/experimental")}>Aula experimental de pilates</Button>,
        ...avaliaveis.map((m) => <Button key={m} size="sm" variant={r.podeExperimental ? "outline" : undefined} onClick={() => irAvaliar(m)}>Avaliação de {PARA[m]}</Button>),
      ].filter(Boolean),
    };
    else {
      // Matriculado(a): mostra em quê e oferece a outra modalidade
      const mods = [me.liberado_pilates && "Pilates", me.liberado_fisioterapia && "Fisioterapia"].filter(Boolean);
      const botoes = [];
      let oferta = null;
      if (!me.liberado_fisioterapia && r.avaliacaoPendente("FISIOTERAPIA")) {
        oferta = "Sua avaliação de fisioterapia está marcada. Depois dela, a clínica faz sua matrícula na fisioterapia.";
      } else if (!me.liberado_fisioterapia && r.podeAvaliar("FISIOTERAPIA")) {
        oferta = "Deseja fazer também uma avaliação de fisioterapia?";
        botoes.push(<Button key="af" size="sm" variant="outline" onClick={() => irAvaliar("FISIOTERAPIA")}>Marcar avaliação de fisioterapia</Button>);
      } else if (!me.liberado_pilates && r.podeExperimental) {
        oferta = "Deseja fazer também uma aula experimental de pilates?";
        botoes.push(<Button key="e" size="sm" variant="outline" onClick={() => ir("#/paciente/experimental")}>Marcar aula experimental de pilates</Button>);
      }
      passo = {
        cor: "verde", rotulo: "STATUS", titulo: `Matriculado(a) em ${mods.join(" e ")}`,
        texto: oferta || "Agende suas sessões quando quiser.",
        botoes,
      };
    }
  }

  // Semana escolhida (de segunda a domingo); não volta antes da semana atual
  const segundaAtual = segundaDaSemana(new Date());
  const iniSemana = semana.getTime(), fimSemana = addDias(semana, 7).getTime();
  const daSemana = r.ativos.filter((a) => { const t = new Date(a.inicio).getTime(); return t >= iniSemana && t < fimSemana; });
  const ehEstaSemana = iniSemana === segundaAtual.getTime();
  const mudarSemana = (d) => { const s2 = segundaDaSemana(d); setSemana(s2 < segundaAtual ? segundaAtual : s2); };

  const passoAtual = me?.liberado_pilates || me?.liberado_fisioterapia ? 3 : r.avaliacoesAtivas.length ? 2 : 1;

  return (
    <PacienteShell ativa="inicio">
      <div className="page-title">
        <div>
          <h1>Olá, {primeiroNome(me?.nome_completo)}</h1>
          <div className="so-mobile" style={{ marginTop: 8 }}>{chipPaciente(me)}</div>
          <p className="page-desc">{query.bemvindo ? "Sua conta foi criada. Vamos começar pela avaliação inicial." : "Acompanhe seus atendimentos, remarque, cancele e marque novas sessões."}</p>
        </div>
      </div>
      <ErroBox erro={meus.erro} onTentar={meus.recarregar} />
      <div className={`cols inicio-cols ${temRemarcacoes ? "com-remarcacoes" : ""}`}>
        <div className="col inicio-col" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {!meus.dados && meus.carregando && <div className="card"><Carregando /></div>}
          {semPagamento.map((a) => (
            <div key={a.id} className="aviso-vermelho aviso-sem-pagamento">
              <span style={{ flex: 1 }}><strong>Horário cancelado por não efetuação do pagamento.</strong> Sua {a.experimental ? "aula experimental de pilates" : "avaliação de fisioterapia"} de {fmtQuando(a.inicio)} foi cancelada porque a clínica não recebeu o pagamento.</span>
              <Button size="sm" onClick={() => ir(a.experimental ? "#/paciente/avaliacao?para=PILATES" : "#/paciente/avaliacao?para=FISIOTERAPIA")}>{a.experimental ? "Marcar nova aula experimental" : "Marcar nova avaliação de fisioterapia"}</Button>
            </div>
          ))}
          {passo && (
            <div className={`card passo-card card-roxo passo-${passo.cor}`}>
              {passo.rotulo !== null && <p className="eyebrow">{passo.rotulo || "PRÓXIMO PASSO"}</p>}
              <h2 style={{ fontSize: 26, margin: "4px 0 8px" }}>{passo.titulo}</h2>
              <p className="muted">{passo.texto}</p>
              {passo.botoes && passo.botoes.length > 0 && <div className="ag-acoes" style={{ marginTop: 16 }}>{passo.botoes}</div>}
            </div>
          )}

          {meus.dados && (
            <div className="inicio-semana pac-secao">
              <div className="secao-titulo">
                <h3>{ehEstaSemana ? "Atendimentos desta semana" : "Atendimentos da semana"}</h3>
              </div>
              <div className="inicio-semana-filtro">
                <SeletorDia dia={chaveDia(semana)} passo={7} onMudar={mudarSemana} rotulo={`${fmtDiaCurto(semana)} a ${fmtDiaCurto(addDias(semana, 6))}`} />
              </div>
              {daSemana.length === 0 && <Vazio>{ehEstaSemana ? "Nenhum atendimento até domingo." : "Nenhum atendimento nesta semana."}</Vazio>}
              {daSemana.length > 0 && <div className="inicio-lista pac-tabela">
                <table className="table">
                  <colgroup><col style={{ width: "19%" }} /><col style={{ width: "23%" }} /><col style={{ width: "20%" }} /><col /></colgroup>
                  <thead><tr><th>Horário</th><th>Atendimento</th><th>Situação</th><th>Ações</th></tr></thead>
                  <tbody>
                    {daSemana.map((a) => (
                      <ItemAtendimento key={a.id} a={a} acoes={<AcoesAtendimentoPaciente a={a} onMudou={recarregar} antecedencia={cfg.dados?.antecedencia_aviso_falta_min ?? 120} />} />
                    ))}
                  </tbody>
                </table>
              </div>}
            </div>
          )}

          {repos.dados && repos.dados.length > 0 && (
            <div className="pac-secao" ref={refRemarcacoes}>
              <div className="secao-titulo"><h3>Remarcações disponíveis</h3><Chip color="verde">{repos.dados.length}</Chip></div>
              <p className="muted" style={{ fontSize: 14, marginBottom: 8 }}>Atendimentos cancelados com remarcação liberada. Escolha um novo horário da mesma modalidade. A remarcação não pode ser remarcada.</p>
              <div className="pac-tabela">
                <table className="table">
                  <thead><tr><th>Atendimento</th><th>Cancelado</th><th>Vale até</th><th>Ações</th></tr></thead>
                  <tbody>
                    {repos.dados.map((x) => (
                      <tr key={x.id}>
                        <td data-label="Atendimento"><ModChip mod={x.modalidade} /></td>
                        <td data-label="Cancelado"><div className="pac-cel"><span>{fmtQuando(x.cancelado_em_horario_de)}</span>{x.motivo_cancelamento && <small className="muted">{x.motivo_cancelamento}</small>}</div></td>
                        <td data-label="Vale até"><strong>{fmtDataBR(x.vale_ate)}</strong></td>
                        <td data-label="Ações"><Button size="sm" variant="outline" onClick={() => ir(`#/paciente/remarcar/${x.id}`)}>Escolher horário</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        {(() => {
          const antecedencia = cfg.dados?.antecedencia_aviso_falta_min ?? 120;
          const avalFisio = r.ativos.filter((a) => a.modalidade === "AVALIACAO" && (a.avaliacao_para === "FISIOTERAPIA" || a.avaliacao_para === "AMBAS"));
          const sessoesFisio = r.ativos.filter((a) => a.modalidade === "FISIOTERAPIA");
          const cards = [];
          if (me?.liberado_pilates) cards.push(<HorariosFixosCard key="p" fixos={fixos.dados} carregando={fixos.carregando} flexivel={me.pilates_flexivel} />);
          if (expMarcadas.length) cards.push(
            <div key="ex" className="card fixos-card card-roxo">
              <h3 style={{ fontSize: 22 }}>Aula experimental de pilates</h3>
              {expMarcadas.map((a) => (
                <div key={a.id} className="fixo-linha" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
                  <div><strong>{cap(fmtDiaLongo(a.inicio))}</strong><small className="muted">{fmtHora(a.inicio)} às {fmtHora(a.fim)}</small><div style={{ marginTop: 6 }}><ChipConfirmacao a={a} /></div></div>
                  <AcoesAtendimentoPaciente a={a} onMudou={recarregar} antecedencia={antecedencia} />
                </div>
              ))}
            </div>,
          );
          if (avalFisio.length) cards.push(
            <div key="af" className="card fixos-card card-roxo">
              <h3 style={{ fontSize: 22 }}>Avaliação de fisioterapia</h3>
              {avalFisio.map((a) => (
                <div key={a.id} className="fixo-linha" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
                  <div><strong>{cap(fmtDiaLongo(a.inicio))}</strong><small className="muted">{fmtHora(a.inicio)} às {fmtHora(a.fim)}</small><div style={{ marginTop: 6 }}><ChipConfirmacao a={a} /></div></div>
                  <AcoesAtendimentoPaciente a={a} onMudou={recarregar} antecedencia={antecedencia} />
                </div>
              ))}
            </div>,
          );
          if (me?.liberado_fisioterapia) cards.push(
            <div key="f" className="card fixos-card com-tabela">
              <h3 style={{ fontSize: 22 }}>Meus horários de fisioterapia</h3>
              {meus.dados && sessoesFisio.length === 0 && <p className="muted" style={{ fontSize: 14 }}>Nenhuma sessão marcada.</p>}
              {sessoesFisio.length > 0 && <div className="pac-tabela">
                <table className="table">
                  <thead><tr><th>Dia</th><th>Horário</th></tr></thead>
                  <tbody>
                    {sessoesFisio.map((a) => (
                      <tr key={a.id}><td data-label="Dia"><strong>{fmtDiaCurto(a.inicio)}</strong></td><td data-label="Horário">{fmtHora(a.inicio)} às {fmtHora(a.fim)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>}
              <Button size="sm" onClick={() => ir("#/paciente/fisioterapia")}>Marcar fisioterapia</Button>
            </div>,
          );
          if (cards.length) return <div className="col-side inicio-lado">{cards}</div>;
          return (
            <div className="card col-side lateral-info" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <h3 style={{ fontSize: 22 }}>Como funciona</h3>
              <PassosPaciente atual={passoAtual} />
              {me?.queixa_registrada && !r.encerrado && <a className="btn-text" href="#/paciente/queixa" style={{ alignSelf: "flex-start" }}>Ver ou editar minha queixa</a>}
              <div className="aviso-vermelho"><Icon.Alert /> <span>No pilates, avisando com {textoPrazo(antecedencia)} ou mais você ganha uma remarcação, válida por 30 dias. Na fisioterapia, a sessão conta como feita. Não há devolução nem desconto.</span></div>
            </div>
          );
        })()}
      </div>
    </PacienteShell>
  );
}
