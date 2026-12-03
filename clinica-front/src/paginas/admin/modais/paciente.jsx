import { useState } from "react";
import { Modal, ModalAcao, ModalAcoes } from "../../../componentes/Modal";
import { Button, Carregando, Field } from "../../../componentes/basicos";
import { fmtQuando } from "../../../utils/datas";
import { useCarregar } from "../../../hooks/useCarregar";
import { GET, PATCH, POST, PUT } from "../../../servicos/api";
import { LIMITE_PILATES_SEMANA, SITUACAO } from "../../../utils/constantes";
import { DIA_SEMANA_API } from "../../../utils/datas";

export function EditarPacienteModal({ p, onClose }) {
  const [f, setF] = useState({ nome_completo: p.nome_completo, telefone: p.telefone, endereco: p.endereco || "", data_nascimento: p.data_nascimento, duracao_fisioterapia_min: p.duracao_fisioterapia_min, pilates_flexivel: !!p.pilates_flexivel });
  const up = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <ModalAcao open onClose={onClose} title="Editar dados do paciente" wide textoBotao="Salvar"
      acao={() => PATCH(`/pacientes/${p.id}`, { nome_completo: f.nome_completo.trim(), telefone: f.telefone.replace(/\D/g, "") || f.telefone, endereco: f.endereco.trim() || null, data_nascimento: f.data_nascimento, duracao_fisioterapia_min: Number(f.duracao_fisioterapia_min), pilates_flexivel: f.pilates_flexivel })}
      sucesso="Dados atualizados.">
      <Field label="Nome completo" required><input value={f.nome_completo} onChange={up("nome_completo")} /></Field>
      <div className="field-row">
        <Field label="Telefone" required><input value={f.telefone} onChange={up("telefone")} /></Field>
        <Field label="Nascimento" required><input type="date" value={f.data_nascimento} onChange={up("data_nascimento")} /></Field>
      </div>
      <Field label="Endereço" optional="opcional"><input value={f.endereco} onChange={up("endereco")} /></Field>
      <Field label="Duração da sessão de fisioterapia" hint="De 30 a 60 minutos. O paciente escolhe só o início.">
        <select value={f.duracao_fisioterapia_min} onChange={up("duracao_fisioterapia_min")}>{[30, 35, 40, 45, 50, 55, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
      </Field>
      <label className="checkbox-row"><input type="checkbox" checked={f.pilates_flexivel} onChange={(e) => setF((x) => ({ ...x, pilates_flexivel: e.target.checked }))} /><span>Pilates com horário flexível (não vem toda semana: marca aulas avulsas pelo app)</span></label>
    </ModalAcao>
  );
}

export function SituacaoModal({ p, onClose }) {
  const matriculado = p.situacao === "LIBERADO";
  // Alta e interrupção só valem para quem está matriculado
  const opcoes = matriculado ? [["LIBERADO", "Matriculado"], ["ALTA", "Alta"], ["INTERROMPIDO", "Interrompido"]] : [["LIBERADO", "Matriculado"]];
  // Começa na situação de hoje (quem está matriculado já aparece como Matriculado)
  const [situacao, setSituacao] = useState("LIBERADO");
  const [mod, setMod] = useState({ pilates: p.liberado_pilates || !matriculado, fisioterapia: p.liberado_fisioterapia });
  const [motivo, setMotivo] = useState("");
  const avisos = {
    LIBERADO: matriculado
      ? "O paciente já está matriculado. Marque ou desmarque as modalidades para atualizar a matrícula."
      : "Matricula o paciente nas modalidades marcadas, sem precisar de avaliação pelo sistema. Ele passa a poder agendar.",
    ALTA: "Dá alta: cancela os agendamentos futuros e encerra os horários fixos de pilates.",
    INTERROMPIDO: "Interrompe o tratamento: cancela os agendamentos futuros e encerra os horários fixos.",
  };
  const semModalidade = situacao === "LIBERADO" && !mod.pilates && !mod.fisioterapia;
  return (
    <ModalAcao open onClose={onClose} title="Mudar situação" subtitle={`${p.nome_completo} · hoje: ${SITUACAO[p.situacao]?.[0]}`} textoBotao="Confirmar" variante={situacao === "LIBERADO" ? "primary" : "danger-outline"}
      desabilitar={semModalidade}
      acao={() => POST(`/pacientes/${p.id}/situacao`, { situacao, motivo: motivo.trim() || undefined, ...(situacao === "LIBERADO" ? mod : {}) })} sucesso="Situação atualizada. O paciente foi avisado.">
      <Field label="Nova situação">
        <select value={situacao} onChange={(e) => setSituacao(e.target.value)}>
          {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </Field>
      {situacao === "LIBERADO" && (
        <Field label="Matriculado para" error={semModalidade ? "Marque pelo menos uma modalidade" : null}>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            <label className="checkbox-row"><input type="checkbox" checked={mod.pilates} onChange={(e) => setMod((m) => ({ ...m, pilates: e.target.checked }))} /><span>Pilates</span></label>
            <label className="checkbox-row"><input type="checkbox" checked={mod.fisioterapia} onChange={(e) => setMod((m) => ({ ...m, fisioterapia: e.target.checked }))} /><span>Fisioterapia</span></label>
          </div>
        </Field>
      )}
      <div className="aviso-box">{avisos[situacao]}</div>
      <Field label="Motivo" optional="opcional"><textarea maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
    </ModalAcao>
  );
}

/** Cadastro de paciente pela clínica (gera uma senha temporária para o primeiro acesso). */
export function NovoPacienteModal({ onClose }) {
  const [f, setF] = useState({ nome_completo: "", email: "", cpf: "", data_nascimento: "", telefone: "", endereco: "" });
  const up = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const faltando = !f.nome_completo.trim() || !f.email.trim() || f.cpf.replace(/\D/g, "").length !== 11 || !f.data_nascimento || f.telefone.replace(/\D/g, "").length < 8;
  return (
    <ModalAcao open onClose={onClose} title="Novo paciente" subtitle="O paciente entra aguardando avaliação. Depois você pode matriculá-lo direto pela ficha." wide textoBotao="Cadastrar paciente" desabilitar={faltando}
      acao={() => POST("/pacientes", { ...f, nome_completo: f.nome_completo.trim(), email: f.email.trim(), endereco: f.endereco.trim() || undefined })}>
      <Field label="Nome completo" required><input value={f.nome_completo} onChange={up("nome_completo")} placeholder="Maria da Silva" /></Field>
      <div className="field-row">
        <Field label="E-mail" required hint="Usado para entrar no sistema"><input type="email" value={f.email} onChange={up("email")} placeholder="paciente@email.com" /></Field>
        <Field label="Telefone / WhatsApp" required><input inputMode="tel" value={f.telefone} onChange={up("telefone")} placeholder="(81) 90000-0000" /></Field>
      </div>
      <div className="field-row">
        <Field label="CPF" required><input inputMode="numeric" value={f.cpf} onChange={up("cpf")} placeholder="000.000.000-00" /></Field>
        <Field label="Data de nascimento" required><input type="date" value={f.data_nascimento} onChange={up("data_nascimento")} /></Field>
      </div>
      <Field label="Endereço" optional="opcional"><input value={f.endereco} onChange={up("endereco")} placeholder="Rua, número - bairro" /></Field>
    </ModalAcao>
  );
}

/** Mostra a senha temporária gerada (aparece uma vez só). */
export function SenhaGeradaModal({ senha, titulo = "Senha temporária criada", onClose, children }) {
  return (
    <Modal open={!!senha} onClose={onClose} title={titulo} subtitle="A senha aparece só agora. Repasse ao paciente.">
      {senha && <>
        <div className="senha-gerada">{senha.senha_temporaria}</div>
        <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>Login: {senha.email} · ele cria uma senha nova no primeiro acesso (válida até {fmtQuando(senha.expira_em)}).</p>
        <ModalAcoes>
          <Button variant="outline" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(senha.senha_temporaria); }}>Copiar senha</Button>
          {children}
        </ModalAcoes>
      </>}
    </Modal>
  );
}

export function LiberarAvaliacaoModal({ p, onClose }) {
  const [motivo, setMotivo] = useState("");
  return (
    <ModalAcao open onClose={onClose} title="Liberar nova avaliação" subtitle={p.nome_completo} textoBotao="Liberar"
      acao={() => POST(`/pacientes/${p.id}/liberar-nova-avaliacao`, { motivo: motivo.trim() || undefined })} sucesso="Nova avaliação liberada. O paciente foi avisado.">
      <p style={{ fontSize: 14 }}>O paciente poderá marcar uma nova avaliação (de qualquer modalidade) pelo app.</p>
      <Field label="Mensagem para o paciente" optional="opcional"><textarea maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
    </ModalAcao>
  );
}

/** Fixa uma turma de pilates; com `trocar`, muda o horário fixo do aluno para outro. */
export function FixarTurmaAdminModal({ p, trocar = null, onClose }) {
  const turmas = useCarregar(() => GET("/pilates/turmas"), []);
  const fixos = useCarregar(() => GET(`/pilates/fixos?paciente_id=${p.id}`), [p.id]);
  const [sel, setSel] = useState(null);
  const todas = turmas.dados || [];
  const meus = (fixos.dados || []).filter((f) => f.id !== trocar?.id);
  const diasComTurma = new Set(meus.map((f) => f.dia_semana));
  const noLimite = meus.length >= LIMITE_PILATES_SEMANA;
  // Só aparecem as turmas que o aluno pode fixar: dia sem turma dele e com vaga em todas as aulas
  const ehAtual = (x) => trocar && x.dia_semana === trocar.dia_semana && x.hora === trocar.hora;
  const pode = (x) => !ehAtual(x) && !noLimite && !diasComTurma.has(x.dia_semana) && x.menor_vaga >= 1;
  const dias = [1, 2, 3, 4, 5].filter((d) => todas.some((x) => x.dia_semana === d && pode(x)));
  const horas = [...new Set(todas.map((x) => x.hora))].sort();
  const t = sel && todas.find((x) => x.dia_semana === sel.dia && x.hora === sel.hora);
  const algumaLivre = todas.some(pode);
  return (
    <ModalAcao open onClose={onClose} wide title={trocar ? "Mudar horário fixo" : "Fixar turma de pilates"} subtitle={trocar ? `${p.nome_completo} · hoje: ${DIA_SEMANA_API[trocar.dia_semana]} às ${trocar.hora}` : p.nome_completo} textoBotao={trocar ? "Mudar horário" : "Fixar turma"} desabilitar={!t}
      acao={() => (trocar ? PUT(`/pilates/fixos/${trocar.id}`, { dia_semana: t.dia_semana, hora: t.hora }) : POST("/pilates/fixos", { paciente_id: p.id, dia_semana: t.dia_semana, hora: t.hora }))} sucesso={(r) => `Turma fixada; ${r.aulas_reservadas} aula(s) reservada(s).`}>
      {(turmas.carregando || fixos.carregando) && !(turmas.dados && fixos.dados) ? <Carregando /> : (
        <>
          <p className="muted" style={{ fontSize: 13 }}>Até {LIMITE_PILATES_SEMANA} turmas por aluno, em dias diferentes. Aparecem só as turmas com vaga nos dias em que o aluno ainda não tem turma.</p>
          {!noLimite && meus.length > 0 && <p style={{ fontSize: 13 }}>Já tem turma: {meus.map((f) => `${DIA_SEMANA_API[f.dia_semana]} às ${f.hora}`).join(" · ")}</p>}
          {noLimite && <div className="aviso-box">O aluno já tem {LIMITE_PILATES_SEMANA} turmas fixas. Para trocar, remova uma antes.</div>}
          {!noLimite && !algumaLivre && <div className="aviso-box">Nenhuma turma disponível para este aluno.</div>}
          {!noLimite && algumaLivre && (
            <div className="table-wrap fixar-tabela">
              <table className="table">
                <thead><tr><th>Horário</th>{dias.map((d) => <th key={d}>{DIA_SEMANA_API[d]}</th>)}</tr></thead>
                <tbody>
                  {horas.filter((h) => dias.some((d) => { const x = todas.find((y) => y.dia_semana === d && y.hora === h); return x && pode(x); })).map((h) => (
                    <tr key={h}>
                      <td data-label="Horário" style={{ fontWeight: 600 }}>{h}</td>
                      {dias.map((d) => {
                        const x = todas.find((y) => y.dia_semana === d && y.hora === h);
                        const escolhida = sel && sel.dia === d && sel.hora === h;
                        return (
                          <td key={d} data-label={DIA_SEMANA_API[d]}>
                            {x && pode(x) ? (
                              <button type="button" className={`turma-btn ${escolhida ? "selected" : ""}`} onClick={() => setSel({ dia: d, hora: h })}>
                                <strong>{h}</strong><small>{x.menor_vaga} vaga{x.menor_vaga === 1 ? "" : "s"}</small>
                              </button>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {t && <p style={{ fontSize: 14 }}>Escolhida: <strong>{DIA_SEMANA_API[t.dia_semana]}-feira às {t.hora}</strong></p>}
        </>
      )}
    </ModalAcao>
  );
}
