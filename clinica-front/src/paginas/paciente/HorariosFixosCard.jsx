import { useState, useEffect } from "react";
import { ModalAcao } from "../../componentes/Modal";
import { Button, Carregando, Field } from "../../componentes/basicos";
import { useCarregar } from "../../hooks/useCarregar";
import { DEL, GET, POST, PUT } from "../../servicos/api";
import { LIMITE_PILATES_SEMANA } from "../../utils/constantes";
import { DIA_SEMANA_API } from "../../utils/datas";

// ---------- Card lateral do Início: horários fixos de pilates, com troca de dia/horário ----------
export function HorariosFixosCard({ fixos, carregando, onMudou }) {
  const [editar, setEditar] = useState(null); // { fixo } para trocar; { fixo: null } para adicionar
  const [deixar, setDeixar] = useState(null); // horário fixo que o aluno quer deixar
  const lista = fixos || [];
  return (
    <div className="card fixos-card">
      <h3 style={{ fontSize: 22 }}>Meus horários fixos de pilates</h3>
      {carregando && !fixos && <Carregando />}
      {fixos && lista.length === 0 && <p className="muted" style={{ fontSize: 14 }}>Você ainda não escolheu horários.</p>}
      <div className="fixos-lista">
        {lista.map((f) => (
          <div key={f.id} className="fixo-linha">
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{DIA_SEMANA_API[f.dia_semana]}-feira às {f.hora}</strong>
              <small className="muted">{f.aulas_reservadas} aula{Number(f.aulas_reservadas) === 1 ? "" : "s"} reservada{Number(f.aulas_reservadas) === 1 ? "" : "s"}</small>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditar({ fixo: f })}>Mudar</Button>
          </div>
        ))}
      </div>
      {fixos && lista.length < LIMITE_PILATES_SEMANA && (
        <button type="button" className="btn-text" style={{ alignSelf: "flex-start" }} onClick={() => setEditar({ fixo: null })}>+ Adicionar horário</button>
      )}
      <TrocarFixoModal alvo={editar} fixos={lista} onClose={(r, ok) => { setEditar(null); if (ok) onMudou(); }}
        onDeixar={(f) => { setEditar(null); setDeixar(f); }} />
      <ModalAcao open={!!deixar} onClose={(r, ok) => { setDeixar(null); if (ok) onMudou(); }}
        title="Deixar de ir neste dia" textoBotao="Deixar este horário" variante="danger-outline"
        subtitle={deixar ? `${DIA_SEMANA_API[deixar.dia_semana]}-feira às ${deixar.hora}` : ""}
        acao={() => DEL(`/pilates/fixos/${deixar.id}`)}
        sucesso={(r) => `Você deixou o horário. ${r.aulas_canceladas} aula(s) futura(s) cancelada(s).`}>
        <p style={{ fontSize: 14 }}>As próximas aulas deste horário serão canceladas e a vaga fica livre para outro aluno. Depois, se quiser, você pode adicionar outro horário.</p>
      </ModalAcao>
    </div>
  );
}

function TrocarFixoModal({ alvo, fixos, onClose, onDeixar }) {
  const aberto = !!alvo;
  const atual = alvo?.fixo || null;
  const turmas = useCarregar(() => (aberto ? GET("/pilates/turmas") : Promise.resolve(null)), [aberto]);
  const [dia, setDia] = useState(null);
  const [hora, setHora] = useState(null);
  useEffect(() => { if (aberto) { setDia(atual?.dia_semana ?? null); setHora(null); } }, [aberto, atual?.id]);

  // Dias em que o aluno já tem outra turma não podem ser escolhidos (uma por dia)
  const outrosDias = new Set(fixos.filter((f) => f.id !== atual?.id).map((f) => f.dia_semana));
  const todas = turmas.dados || [];
  const dias = [1, 2, 3, 4, 5].filter((d) => todas.some((t) => t.dia_semana === d));
  const doDia = todas.filter((t) => t.dia_semana === dia);
  const ehAtual = (t) => atual && t.dia_semana === atual.dia_semana && t.hora === atual.hora;
  const escolhida = doDia.find((t) => t.hora === hora);

  return (
    <ModalAcao open={aberto} onClose={onClose}
      title={atual ? "Mudar horário fixo" : "Adicionar horário fixo"}
      subtitle={atual ? `Atual: ${DIA_SEMANA_API[atual.dia_semana]}-feira às ${atual.hora}` : "Escolha o dia e o horário da turma"}
      textoBotao={atual ? "Mudar horário" : "Fixar horário"} desabilitar={!escolhida}
      acao={() => (atual ? PUT(`/pilates/fixos/${atual.id}`, { dia_semana: dia, hora }) : POST("/pilates/fixos", { dia_semana: dia, hora }))}
      sucesso={(r) => `Horário fixo: ${DIA_SEMANA_API[r.dia_semana]}-feira às ${r.hora}. ${r.aulas_reservadas} aula(s) reservada(s).`}>
      {turmas.carregando && <Carregando />}
      {turmas.dados && (
        <>
          <Field label="Dia da semana">
            <div className="fixo-dias">
              {dias.map((d) => {
                const ocupado = outrosDias.has(d);
                return (
                  <button key={d} type="button" className={`turma-btn ${dia === d ? "selected" : ""}`} disabled={ocupado}
                    title={ocupado ? "Você já tem turma neste dia" : undefined} onClick={() => { setDia(d); setHora(null); }}>
                    <strong>{DIA_SEMANA_API[d]}</strong>
                  </button>
                );
              })}
            </div>
          </Field>
          {dia && (
            <Field label="Horário">
              <div className="grade-cards">
                {doDia.map((t) => {
                  const cheia = t.menor_vaga < 1;
                  const desab = ehAtual(t) || cheia;
                  return (
                    <button key={t.hora} type="button" className={`turma-btn ${hora === t.hora ? "selected" : ""}`} disabled={desab} onClick={() => setHora(t.hora)}>
                      <span><strong>{t.hora}</strong></span>
                      <small>{ehAtual(t) ? "Seu horário atual" : cheia ? "Turma cheia" : `${t.menor_vaga} vaga${t.menor_vaga === 1 ? "" : "s"}`}</small>
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
          {atual && <p className="muted" style={{ fontSize: 13 }}>As próximas aulas do horário atual são canceladas e as do novo horário ficam reservadas para você.</p>}
          {atual && <button type="button" className="btn-text btn-text-perigo" style={{ alignSelf: "flex-start" }} onClick={() => onDeixar(atual)}>Deixar de ir neste dia</button>}
        </>
      )}
    </ModalAcao>
  );
}
