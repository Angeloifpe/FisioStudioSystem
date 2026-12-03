import { useState, useEffect } from "react";
import { ModalAcao } from "../../../componentes/Modal";
import { Button, Carregando, Chip, ErroBox, Field, InfoBadge, SituacaoChip } from "../../../componentes/basicos";
import { NovoPacienteModal, SenhaGeradaModal } from "./paciente";
import { useCarregar } from "../../../hooks/useCarregar";
import { useOpcoesFisio } from "../../paciente/FisioterapiaPage";
import { GET, POST, qs } from "../../../servicos/api";
import { MOD } from "../../../utils/constantes";
import { addDias, chaveDia, deChave, fmtDiaCurto, fmtHora, fmtQuando, hoje, isoLocal, segundaDaSemana } from "../../../utils/datas";
import { primeiroNome } from "../../../utils/formatos";

export function SeletorHorarioAdmin({ modalidade, pacienteId, excluirId, diaInicial, valor, onChange }) {
  const [dia, setDia] = useState(diaInicial && deChave(diaInicial) >= hoje() ? diaInicial : chaveDia(new Date()));
  const fisio = modalidade === "FISIOTERAPIA";
  const op = useOpcoesFisio(fisio && pacienteId ? dia : null, pacienteId);
  const dados = useCarregar(() => (!modalidade || fisio ? null : GET(`/horarios${qs({ modalidade, de: isoLocal(new Date()), ate: isoLocal(addDias(new Date(), 45)) })}`)), [modalidade]);
  useEffect(() => { onChange(null); }, [modalidade, dia]);
  if (!modalidade) return null;
  if (fisio) {
    const lista = (op.dados?.itens || []).filter((x) => x.horario_id !== excluirId);
    return (
      <>
        <Field label="Dia"><input type="date" min={chaveDia(new Date())} value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} /></Field>
        {!pacienteId && <p className="muted" style={{ fontSize: 13 }}>Escolha o paciente para ver os horários livres.</p>}
        {pacienteId && op.carregando && <Carregando />}
        <ErroBox erro={op.erro} />
        {pacienteId && op.dados && (lista.length ? (
          <Field label={`Horário (sessão do paciente: ${op.dados.duracao} min)`} required>
            <div className="slot-grid">{lista.map((x) => (
              <button type="button" key={x.chave} className={`slot-btn ${valor?.chave === x.chave ? "selected" : ""}`}
                onClick={() => onChange(x.tipo === "horario" ? { chave: x.chave, horario_id: x.horario_id, rotulo: fmtQuando(x.inicio) } : { chave: x.chave, inicio: x.inicio, rotulo: fmtQuando(x.inicio) })}>
                {fmtHora(x.inicio)}{x.extra && <small className="slot-extra">{x.extra}</small>}
              </button>))}
            </div>
          </Field>
        ) : <div className="aviso-box">Sem horários livres de fisioterapia neste dia.</div>)}
      </>
    );
  }
  const livres = (dados.dados || []).filter((h) => !h.bloqueado && h.vagas_restantes > 0 && h.id !== excluirId && new Date(h.inicio) > new Date());
  return (
    <Field label="Horário" required hint={dados.dados && !livres.length ? "Nenhum horário livre nos próximos 45 dias. Abra horários na Agenda." : null}>
      {dados.carregando ? <Carregando /> : livres.length > 0 && <TabelaHorariosSemana livres={livres} valor={valor} onChange={onChange} />}
      <ErroBox erro={dados.erro} />
    </Field>
  );
}

/** Horários livres em tabela: dias da semana nas colunas, horários nas linhas; setas mudam a semana. */
function TabelaHorariosSemana({ livres, valor, onChange }) {
  const primeira = segundaDaSemana(new Date(livres[0].inicio));
  const ultima = segundaDaSemana(new Date(livres[livres.length - 1].inicio));
  const [semana, setSemana] = useState(primeira);
  const ini = semana.getTime(), fim = addDias(semana, 7).getTime();
  const daSemana = livres.filter((h) => { const t = new Date(h.inicio).getTime(); return t >= ini && t < fim; });
  const dias = [...new Set(daSemana.map((h) => chaveDia(h.inicio)))].sort();
  const horas = [...new Set(daSemana.map((h) => fmtHora(h.inicio)))].sort();
  const mudar = (n) => setSemana(addDias(semana, 7 * n));
  return (
    <div className="horarios-semana">
      <div className="horarios-semana-nav">
        <button type="button" className="cal-nav-btn" disabled={semana <= primeira} onClick={() => mudar(-1)} aria-label="Semana anterior">‹</button>
        <strong>{fmtDiaCurto(semana)} a {fmtDiaCurto(addDias(semana, 6))}</strong>
        <button type="button" className="cal-nav-btn" disabled={semana >= ultima} onClick={() => mudar(1)} aria-label="Próxima semana">›</button>
      </div>
      {daSemana.length === 0 ? <div className="aviso-box">Nenhum horário livre nesta semana.</div> : (
        <div className="table-wrap fixar-tabela">
          <table className="table">
            <thead><tr><th>Horário</th>{dias.map((k) => <th key={k}>{fmtDiaCurto(deChave(k))}</th>)}</tr></thead>
            <tbody>
              {horas.map((hh) => (
                <tr key={hh}>
                  <td style={{ fontWeight: 600 }}>{hh}</td>
                  {dias.map((k) => {
                    const h = daSemana.find((x) => chaveDia(x.inicio) === k && fmtHora(x.inicio) === hh);
                    return (
                      <td key={k}>
                        {h && (
                          <button type="button" className={`turma-btn ${valor?.horario_id === h.id ? "selected" : ""}`} onClick={() => onChange({ horario_id: h.id, rotulo: fmtQuando(h.inicio) })}>
                            <strong>{hh}</strong>{h.capacidade > 1 && <small>{h.vagas_restantes} vaga{h.vagas_restantes === 1 ? "" : "s"}</small>}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {valor?.rotulo && <p style={{ fontSize: 14 }}>Escolhido: <strong>{valor.rotulo}</strong></p>}
    </div>
  );
}

export function RemarcarAdminModal({ a, onClose }) {
  const [escolha, setEscolha] = useState(null);
  return (
    <ModalAcao open onClose={onClose} title="Remarcar atendimento" subtitle={`${a.nome_completo} · ${MOD[a.modalidade]} de ${fmtQuando(a.inicio)} (mesma modalidade)`}
      textoBotao="Remarcar" desabilitar={!escolha}
      acao={() => POST(`/agendamentos/${a.id}/remarcar`, escolha.inicio ? { inicio: escolha.inicio } : { horario_id: escolha.horario_id })}
      sucesso={() => `Remarcado para ${escolha.rotulo}. ${primeiroNome(a.nome_completo)} foi avisado(a).`}>
      <SeletorHorarioAdmin modalidade={a.modalidade} pacienteId={a.paciente_id} excluirId={a.horario_id} diaInicial={chaveDia(a.inicio)} valor={escolha} onChange={setEscolha} />
    </ModalAcao>
  );
}

export function AgendarPeloAdminModal({ diaInicial, pacienteInicial, onClose }) {
  const pacientes = useCarregar(() => GET("/pacientes"), []);
  const [pacienteId, setPacienteId] = useState(pacienteInicial?.id || "");
  const [modalidade, setModalidade] = useState("");
  const [para, setPara] = useState("PILATES");
  const [experimental, setExperimental] = useState(false);
  const [escolha, setEscolha] = useState(null);
  // Cadastro rápido: o paciente novo já fica escolhido e a senha temporária aparece para repassar
  const [novoAberto, setNovoAberto] = useState(false);
  const [criado, setCriado] = useState(null);
  // Exceção: a clínica marca em qualquer dia e hora (sexta, fim de semana, feriado, fora da grade)
  const [extra, setExtra] = useState(false);
  const [extraDia, setExtraDia] = useState(diaInicial && deChave(diaInicial) >= hoje() ? diaInicial : chaveDia(new Date()));
  const [extraHora, setExtraHora] = useState("");
  const [extraMin, setExtraMin] = useState(60);
  useEffect(() => { setExtraMin(modalidade === "FISIOTERAPIA" ? (p?.duracao_fisioterapia_min || 30) : 60); }, [modalidade]);
  const extraInicio = (() => {
    if (!extraDia || !/^\d{2}:\d{2}$/.test(extraHora)) return null;
    const d = deChave(extraDia); const [h, m] = extraHora.split(":").map(Number); d.setHours(h, m, 0, 0);
    return d;
  })();
  const extraNoPassado = extraInicio && extraInicio <= new Date();
  const p = (pacientes.dados || []).find((x) => x.id === pacienteId) || pacienteInicial;
  function acao() {
    if (extra) {
      return POST("/agendamentos/extra-pela-clinica", { paciente_id: pacienteId, modalidade, inicio: isoLocal(extraInicio), duracao_min: extraMin,
        experimental: modalidade === "PILATES" && experimental, avaliacao_para: modalidade === "AVALIACAO" ? para : undefined });
    }
    if (modalidade === "FISIOTERAPIA" && escolha.inicio) return POST("/agendamentos/fisioterapia/pela-clinica", { paciente_id: pacienteId, inicio: escolha.inicio });
    return POST("/agendamentos/pela-clinica", { paciente_id: pacienteId, horario_id: escolha.horario_id, experimental: modalidade === "PILATES" && experimental, avaliacao_para: modalidade === "AVALIACAO" ? para : undefined });
  }
  return (
    <>
    <ModalAcao open onClose={onClose} title="Agendar pelo paciente" subtitle="Escolha um horário da agenda ou marque em outro dia e hora. O paciente é avisado." wide
      textoBotao="Agendar" desabilitar={!pacienteId || !modalidade || (extra ? !extraInicio || extraNoPassado : !escolha)} acao={acao}
      sucesso={() => `Agendado para ${extra ? fmtQuando(extraInicio) : escolha.rotulo}.`}>
      <div className="field-row">
        <Field label="Paciente" required>
          {pacienteInicial ? <input value={pacienteInicial.nome_completo} disabled /> : (
            <div className="paciente-com-novo">
              <select value={pacienteId} onChange={(e) => { setPacienteId(e.target.value); setEscolha(null); }}>
                <option value="">Escolha…</option>
                {(pacientes.dados || []).map((x) => <option key={x.id} value={x.id}>{x.nome_completo}</option>)}
              </select>
              <Button type="button" variant="outline" size="sm" onClick={() => setNovoAberto(true)}>Novo paciente</Button>
            </div>
          )}
        </Field>
        <Field label="Atendimento" required>
          <select value={modalidade} onChange={(e) => { setModalidade(e.target.value); setEscolha(null); }}>
            <option value="">Escolha…</option>
            <option value="AVALIACAO">Avaliação</option>
            <option value="PILATES">Pilates</option>
            <option value="FISIOTERAPIA">Fisioterapia</option>
          </select>
        </Field>
      </div>
      {p && <div className="ag-tags"><SituacaoChip situacao={p.situacao} />{p.liberado_pilates && <Chip color="verde">Matriculado pilates</Chip>}{p.liberado_fisioterapia && <Chip color="verde">Matriculado fisioterapia</Chip>}</div>}
      {modalidade === "AVALIACAO" && (
        <Field label="Avaliação para"><select value={para} onChange={(e) => setPara(e.target.value)}><option value="PILATES">Pilates</option><option value="FISIOTERAPIA">Fisioterapia</option></select></Field>
      )}
      {modalidade === "PILATES" && <label className="checkbox-row"><input type="checkbox" checked={experimental} onChange={(e) => setExperimental(e.target.checked)} /><span>Aula experimental (paciente ainda não liberado para o pilates)</span></label>}
      {modalidade && (
        <div className="seg-quando" role="group" aria-label="Quando">
          <button type="button" className={!extra ? "ativo" : ""} aria-pressed={!extra} onClick={() => setExtra(false)}>Horários da agenda</button>
          <button type="button" className={extra ? "ativo" : ""} aria-pressed={extra} onClick={() => { setExtra(true); setEscolha(null); }}>Outro dia ou horário</button>
        </div>
      )}
      {modalidade && extra && (
        <>
          <div className="field-row">
            <Field label="Dia" required><input type="date" min={chaveDia(new Date())} value={extraDia} onChange={(e) => setExtraDia(e.target.value)} /></Field>
            <Field label="Início" required><input type="time" step="300" value={extraHora} onChange={(e) => setExtraHora(e.target.value)} /></Field>
            <Field label="Duração" required>
              <select value={extraMin} onChange={(e) => setExtraMin(Number(e.target.value))}>{[15, 20, 30, 40, 45, 50, 60, 90, 120].map((x) => <option key={x} value={x}>{x} min</option>)}</select>
            </Field>
          </div>
          {extraNoPassado ? <div className="aviso-box">Este horário já passou.</div>
            : <InfoBadge>Exceção da clínica: vale para qualquer dia, inclusive sexta, fim de semana e feriado, e fora da grade. O horário é criado só para este atendimento e some se ele for cancelado.</InfoBadge>}
        </>
      )}
      {!extra && <SeletorHorarioAdmin modalidade={modalidade} pacienteId={pacienteId} diaInicial={diaInicial} valor={escolha} onChange={setEscolha} />}
    </ModalAcao>
    {/* Fora do formulário de agendar: o envio do cadastro não pode disparar o "Agendar" */}
      {novoAberto && (
        <NovoPacienteModal onClose={(r, ok) => {
          setNovoAberto(false);
          if (ok && r?.id) { setCriado(r); setPacienteId(r.id); setEscolha(null); pacientes.recarregar(); }
        }} />
      )}
      <SenhaGeradaModal senha={criado} titulo="Paciente cadastrado" onClose={() => setCriado(null)}>
        <Button onClick={() => setCriado(null)}>Continuar agendamento</Button>
      </SenhaGeradaModal>
    </>
  );
}
