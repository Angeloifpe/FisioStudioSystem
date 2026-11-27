import { useState } from "react";
import { Modal, ModalAcao, ModalAcoes } from "../../../componentes/Modal";
import { Button, Carregando, Field } from "../../../componentes/basicos";
import { fmtQuando } from "../../../utils/datas";
import { useCarregar } from "../../../hooks/useCarregar";
import { GET, PATCH, POST } from "../../../servicos/api";
import { LIMITE_PILATES_SEMANA, SITUACAO } from "../../../utils/constantes";
import { DIA_SEMANA_API } from "../../../utils/datas";

export function EditarPacienteModal({ p, onClose }) {
  const [f, setF] = useState({ nome_completo: p.nome_completo, telefone: p.telefone, endereco: p.endereco || "", data_nascimento: p.data_nascimento, duracao_fisioterapia_min: p.duracao_fisioterapia_min });
  const up = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <ModalAcao open onClose={onClose} title="Editar dados do paciente" wide textoBotao="Salvar"
      acao={() => PATCH(`/pacientes/${p.id}`, { nome_completo: f.nome_completo.trim(), telefone: f.telefone.replace(/\D/g, "") || f.telefone, endereco: f.endereco.trim() || null, data_nascimento: f.data_nascimento, duracao_fisioterapia_min: Number(f.duracao_fisioterapia_min) })}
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

export function FixarTurmaAdminModal({ p, onClose }) {
  const turmas = useCarregar(() => GET("/pilates/turmas"), []);
  const [sel, setSel] = useState("");
  const t = (turmas.dados || []).find((x) => `${x.dia_semana}|${x.hora}` === sel);
  return (
    <ModalAcao open onClose={onClose} title="Fixar turma de pilates" subtitle={p.nome_completo} textoBotao="Fixar turma" desabilitar={!t}
      acao={() => POST("/pilates/fixos", { paciente_id: p.id, dia_semana: t.dia_semana, hora: t.hora })} sucesso={(r) => `Turma fixada; ${r.aulas_reservadas} aula(s) reservada(s).`}>
      {turmas.carregando ? <Carregando /> : (
        <Field label="Turma" hint={`Até ${LIMITE_PILATES_SEMANA} turmas por aluno, em dias diferentes.`}>
          <select value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="">Escolha…</option>
            {(turmas.dados || []).map((x) => <option key={`${x.dia_semana}|${x.hora}`} value={`${x.dia_semana}|${x.hora}`}>{DIA_SEMANA_API[x.dia_semana]} às {x.hora} · {x.alunos_fixos} fixo(s){x.menor_vaga < 1 ? " · alguma aula cheia" : ""}</option>)}
          </select>
        </Field>
      )}
    </ModalAcao>
  );
}
