import { useState, useEffect } from "react";
import { Redirecionar } from "../../componentes/Redirecionar";
import { Button, Carregando, Field } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { EscolherHorario, useEnviar } from "./EscolherHorario";
import { PacienteShell } from "./PacienteShell";
import { AvisoSemDevolucao, PagamentoModal } from "./PagamentoModal";
import { regrasPaciente } from "./regras";
import { GET, POST } from "../../servicos/api";
import { fmtQuando } from "../../utils/datas";

// Primeiro atendimento: aula experimental de pilates ou avaliação de fisioterapia
const TIPOS = {
  EXPERIMENTAL: { nome: "Aula experimental de pilates", titulo: <>Marque sua aula experimental de <span style={{ color: "var(--primaria)" }}>pilates</span></>, texto: "Conheça o pilates antes de se matricular. É uma aula por pessoa." },
  FISIOTERAPIA: { nome: "Avaliação de fisioterapia", titulo: <>Marque sua avaliação inicial de <span style={{ color: "var(--primaria)" }}>fisioterapia</span></>, texto: "Escolha o melhor dia e horário. Depois da avaliação, a clínica libera a fisioterapia." },
};

export function AvaliacaoPage({ query }) {
  const { me, recarregarMe, toast } = useApp();
  const meus = useCarregar(() => GET("/agendamentos/meus"), []);
  const r = regrasPaciente(me, meus.dados);
  const pode = (t) => (t === "EXPERIMENTAL" ? r.podeExperimental : r.podeAvaliar("FISIOTERAPIA"));
  const opcoes = ["EXPERIMENTAL", "FISIOTERAPIA"].filter(pode);
  const inicial = query.para === "FISIOTERAPIA" ? "FISIOTERAPIA" : query.para ? "EXPERIMENTAL" : null;
  const [tipo, setTipo] = useState(inicial);
  const env = useEnviar();
  const [pagamento, setPagamento] = useState(null);
  useEffect(() => { if (meus.dados && (!tipo || !opcoes.includes(tipo)) && opcoes.length) setTipo(opcoes[0]); }, [meus.dados]);
  // Antes do primeiro atendimento, o paciente conta sobre a queixa
  if (me && me.queixa_registrada === false) return <Redirecionar para={`#/paciente/queixa?proximo=avaliacao${query.para ? `&para=${query.para}` : ""}`} />;

  // Escolhido o horário, vem o pagamento; o horário só é gravado junto com a forma de pagamento
  function confirmar(h) {
    const experimental = tipo === "EXPERIMENTAL";
    const corpo = experimental ? { horario_id: h.id, experimental: true } : { horario_id: h.id, avaliacao_para: "FISIOTERAPIA" };
    setPagamento({ experimental, nome: TIPOS[tipo].nome, quando: fmtQuando(h.inicio), onConfirmar: (forma) => POST("/agendamentos", { ...corpo, forma_pagamento: forma }) });
  }
  function fecharPagamento(r) {
    const p = pagamento;
    setPagamento(null);
    if (!r) return; // voltou sem pagar: nada foi marcado
    toast(r.forma === "PIX" ? `${p.nome} agendada para ${p.quando}.` : `${p.nome} reservada para ${p.quando}: aguardando pagamento na clínica.`);
    recarregarMe(); ir("#/paciente");
  }
  const motivo = (t) => (t === "EXPERIMENTAL" ? (me?.liberado_pilates ? "Você já está matriculado(a)" : "Já marcada ou já feita") : r.liberado("FISIOTERAPIA") ? "Você já está matriculado(a)" : "Já marcada");

  return (
    <PacienteShell ativa="inicio">
      <div className="page-title">
        <div>
          <h1>{tipo ? TIPOS[tipo].titulo : "Marque seu primeiro atendimento"}</h1>
          <p>{tipo ? TIPOS[tipo].texto : "Escolha o melhor dia e horário."}</p>
        </div>
      </div>
      {meus.carregando && <Carregando />}
      {meus.dados && opcoes.length === 0 && (
        <div className="card" style={{ maxWidth: 620 }}>
          <h3 style={{ fontSize: 22, marginBottom: 8 }}>Nada disponível para marcar</h3>
          <p className="muted">{me?.nova_avaliacao_bloqueada ? "Depois de não ser matriculado(a), uma nova avaliação só pode ser marcada quando a clínica liberar." : "Você já marcou a aula experimental e a avaliação de fisioterapia, ou já está matriculado(a)."}</p>
          <Button style={{ marginTop: 16 }} variant="outline" onClick={() => ir("#/paciente")}>Voltar ao início</Button>
        </div>
      )}
      {meus.dados && opcoes.length > 0 && (
        <>
          <div className="card card-sm bloco-modalidade" style={{ marginBottom: 20 }}>
            <Field label="O que você quer marcar?" required>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {["EXPERIMENTAL", "FISIOTERAPIA"].map((t) => {
                  const ok = opcoes.includes(t);
                  return (
                    <label key={t} className={`radio-card ${tipo === t ? "selected" : ""}`} style={{ flex: 1, minWidth: 200, opacity: ok ? 1 : 0.5, cursor: ok ? "pointer" : "not-allowed" }}>
                      <input type="radio" style={{ display: "none" }} disabled={!ok} checked={tipo === t} onChange={() => setTipo(t)} />
                      <span className="radio-dot">{tipo === t && <span className="inner" />}</span>
                      <span>{TIPOS[t].nome}<br /><small className="muted">{ok ? "Disponível" : motivo(t)}</small></span>
                    </label>
                  );
                })}
              </div>
            </Field>
          </div>
          {tipo && <AvisoSemDevolucao experimental={tipo === "EXPERIMENTAL"} style={{ marginBottom: 20 }} />}
          {tipo && <EscolherHorario key={tipo} modalidade={tipo === "EXPERIMENTAL" ? "PILATES" : "AVALIACAO"} diasAFrente={tipo === "EXPERIMENTAL" ? 30 : 60}
            onConfirmar={confirmar} textoBotao="Continuar para o pagamento"
            resumo={[["Atendimento", TIPOS[tipo].nome]]} enviando={env.enviando} erro={env.erro} />}
        </>
      )}
      <PagamentoModal pagamento={pagamento} onClose={fecharPagamento} />
    </PacienteShell>
  );
}
