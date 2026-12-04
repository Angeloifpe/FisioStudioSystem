import { useState, useEffect, useRef } from "react";
import { Modal, ModalAcao } from "../../../componentes/Modal";
import { Button, Carregando, Chip, ErroBox, Field, InfoBadge } from "../../../componentes/basicos";
import { useApp } from "../../../componentes/contexto";
import { useCarregar } from "../../../hooks/useCarregar";

import { DEL, GET, PATCH, POST, PUT } from "../../../servicos/api";
import { MOD } from "../../../utils/constantes";
import { addDias, chaveDia, deChave, fmtDataBR, fmtQuando, hoje, isoLocal } from "../../../utils/datas";

export function NovoHorarioModal({ open, onClose, diaInicial }) {
  const [modalidade, setModalidade] = useState("AVALIACAO");
  const [dia, setDia] = useState(diaInicial && deChave(diaInicial) > hoje() ? diaInicial : chaveDia(addDias(new Date(), 1)));
  const [ini, setIni] = useState("08:00");
  const [dur, setDur] = useState(60);
  const grade = useCarregar(() => (open ? GET("/pilates/grade") : null), [open]);
  useEffect(() => { setDur(modalidade === "FISIOTERAPIA" ? 30 : 60); }, [modalidade]);
  if (!open) return null;
  const [h, m] = ini.split(":").map(Number);
  const inicio = deChave(dia); inicio.setHours(h || 0, m || 0, 0, 0);
  const fim = new Date(inicio.getTime() + dur * 60000);
  const diaSemana = ((deChave(dia).getDay() + 6) % 7) + 1;
  // Quarta à tarde a clínica não abre: só ela abre horários avulsos de fisioterapia
  const quartaTarde = modalidade === "FISIOTERAPIA" && diaSemana === 3 && (h || 0) >= 12;
  const aulasDoDia = (grade.dados || []).find((g) => g.dia_semana === diaSemana)?.aulas || [];
  return (
    <ModalAcao open onClose={onClose} title="Novo horário" subtitle="Abra um horário na agenda. Ele precisa caber no horário de funcionamento do dia."
      textoBotao="Abrir horário" acao={() => POST("/horarios", { modalidade, inicio: isoLocal(inicio), fim: isoLocal(fim), ...(quartaTarde ? { excecao_funcionamento: true } : {}) })}
      sucesso={`Horário aberto: ${MOD[modalidade]} em ${fmtQuando(inicio)}.`}>
      <Field label="Atendimento" required>
        <select value={modalidade} onChange={(e) => setModalidade(e.target.value)}><option value="AVALIACAO">Avaliação</option><option value="FISIOTERAPIA">Fisioterapia</option><option value="PILATES">Pilates</option></select>
      </Field>
      <div className="field-row">
        <Field label="Dia" required><input type="date" min={chaveDia(new Date())} value={dia} onChange={(e) => setDia(e.target.value)} /></Field>
        <Field label="Início" required><input type="time" value={ini} step="300" onChange={(e) => setIni(e.target.value)} /></Field>
        <Field label="Duração" required>
          <select value={dur} onChange={(e) => setDur(Number(e.target.value))}>{[30, 40, 45, 50, 60, 90].map((x) => <option key={x} value={x}>{x} min</option>)}</select>
        </Field>
      </div>
      {modalidade === "PILATES" && <InfoBadge>Aula de pilates só nos horários da grade.{aulasDoDia.length ? ` Neste dia: ${aulasDoDia.map((a) => a.inicio).join(", ")}.` : " Não há aulas na grade neste dia."}</InfoBadge>}
      {quartaTarde && <InfoBadge>Quarta à tarde a clínica não abre. Este horário de fisioterapia será uma exceção e aparece para os pacientes marcarem.</InfoBadge>}
      {modalidade === "FISIOTERAPIA" && !quartaTarde && <InfoBadge>Fisioterapia não pode cair nas aulas da grade de pilates. O paciente também pode marcar sozinho só pelo início, sem a clínica abrir horário.</InfoBadge>}
    </ModalAcao>
  );
}

const DIAS_ABRIR = [[1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"]];
const AVALIACOES_PADRAO = { 1: ["10:00", 60], 2: ["10:30", 30], 3: ["10:00", 60], 4: ["10:30", 30], 5: ["", 60] };

// Abre de uma vez as aulas da grade de pilates e as avaliações de um período
export function AbrirHorariosModal({ onClose }) {
  const [de, setDe] = useState(chaveDia(new Date()));
  const [ate, setAte] = useState(chaveDia(addDias(new Date(), 60)));
  const [pilates, setPilates] = useState(true);
  const [aval, setAval] = useState(AVALIACOES_PADRAO);
  const avaliacoes = DIAS_ABRIR.filter(([d]) => aval[d][0]).map(([d]) => ({ dia_semana: d, inicio: aval[d][0], minutos: aval[d][1] }));
  return (
    <ModalAcao open onClose={onClose} title="Abrir horários"
      textoBotao="Abrir horários" acao={() => POST("/horarios/abrir-periodo", { de, ate, pilates, avaliacoes })}
      sucesso={(r) => `${r.aulas_abertas} aula(s) de pilates e ${r.avaliacoes_abertas} avaliação(ões) aberta(s).`}>
      <div className="field-row">
        <Field label="De" required><input type="date" min={chaveDia(new Date())} value={de} onChange={(e) => setDe(e.target.value)} /></Field>
        <Field label="Até" required><input type="date" min={de} value={ate} onChange={(e) => setAte(e.target.value)} /></Field>
      </div>
      <label className="abrir-check"><input type="checkbox" checked={pilates} onChange={(e) => setPilates(e.target.checked)} /> Aulas de pilates da grade</label>
      <div className="abrir-aval">
        <strong>Avaliações de fisioterapia</strong>
        <small className="muted">Deixe o horário em branco nos dias sem avaliação.</small>
        {DIAS_ABRIR.map(([d, nome]) => (
          <div key={d} className="abrir-linha">
            <span>{nome}</span>
            <input type="time" step="300" aria-label={`Início da avaliação de ${nome}`} value={aval[d][0]} onChange={(e) => setAval({ ...aval, [d]: [e.target.value, aval[d][1]] })} />
            <select aria-label={`Duração da avaliação de ${nome}`} value={aval[d][1]} onChange={(e) => setAval({ ...aval, [d]: [aval[d][0], Number(e.target.value)] })}>{[30, 40, 45, 50, 60, 90].map((x) => <option key={x} value={x}>{x} min</option>)}</select>
          </div>
        ))}
      </div>
    </ModalAcao>
  );
}

export function VagasModal({ h, onClose }) {
  const [cap, setCap] = useState(h.capacidade);
  const ocup = h.capacidade - h.vagas_restantes;
  return (
    <ModalAcao open onClose={onClose} title="Vagas desta aula" subtitle={`Pilates · ${fmtQuando(h.inicio)} · ${ocup} aluno(s) agendado(s)`} textoBotao="Salvar"
      acao={() => PATCH(`/horarios/${h.id}`, { capacidade: Number(cap) })} sucesso="Vagas atualizadas.">
      <Field label="Vagas (1 a 8)" hint={`Não dá para ficar abaixo dos ${ocup} já agendados.`}>
        <select value={cap} onChange={(e) => setCap(e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n} disabled={n < ocup}>{n}</option>)}</select>
      </Field>
    </ModalAcao>
  );
}

export function FeriadosModal({ onClose }) {
  const lista = useCarregar(() => GET("/feriados"), []);
  const [data, setData] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("MUNICIPAL");
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const { toast } = useApp();
  async function adicionar(e) {
    e.preventDefault(); setErro(null); setEnviando(true);
    try { const r = await POST("/feriados", { data, nome, tipo }); toast(`Feriado cadastrado. ${r.atendimentos_cancelados} atendimento(s) cancelado(s) e avisado(s).`); setData(""); setNome(""); lista.recarregar(); }
    catch (x) { setErro(x); } finally { setEnviando(false); }
  }
  async function remover(f) {
    try { await DEL(`/feriados/${f.data}`); toast("Feriado removido."); lista.recarregar(); } catch (x) { setErro(x); }
  }
  return (
    <Modal open onClose={() => onClose()} title="Feriados" subtitle="Sem atendimento em feriado. Cadastrar um feriado cancela os atendimentos do dia e avisa os pacientes, sem remarcação." wide>
      <form onSubmit={adicionar} style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 18 }}>
        <div className="field-row">
          <Field label="Data" required><input type="date" value={data} onChange={(e) => setData(e.target.value)} required /></Field>
          <Field label="Nome" required><input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: São João" required /></Field>
          <Field label="Tipo"><select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="MUNICIPAL">Municipal</option><option value="FACULTATIVO">Ponto facultativo</option><option value="ESTADUAL">Estadual</option><option value="NACIONAL">Nacional</option><option value="OUTRO">Outro</option></select></Field>
        </div>
        <ErroBox erro={erro} />
        <div><Button type="submit" size="sm" carregando={enviando}>Cadastrar feriado</Button></div>
      </form>
      {lista.carregando && <Carregando />}
      <div className="lista-simples" style={{ maxHeight: 320, overflowY: "auto" }}>
        {(lista.dados || []).map((f) => (
          <div key={f.data} className="list-row">
            <span style={{ width: 96, fontWeight: 600 }}>{fmtDataBR(f.data)}</span>
            <span style={{ flex: 1 }}>{f.nome} <small className="muted">· {f.tipo.toLowerCase()}</small></span>
            <button className="btn-text" style={{ fontSize: 13 }} onClick={() => remover(f)}>Remover</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

// Tipos de horário da grade. "Aula experimental" é uma turma de pilates que também recebe experimentais.
const TIPOS_GRADE = { PILATES: "Pilates", EXPERIMENTAL: "Aula experimental", AVALIACAO: "Avaliação", FISIOTERAPIA: "Fisioterapia" };
const SIGLA_TIPO = { PILATES: "", EXPERIMENTAL: "", AVALIACAO: "Avaliação", FISIOTERAPIA: "Fisio" };
const tipoDaAula = (a) => ((a.tipo || "PILATES") === "PILATES" ? (a.aceita_experimental ? "EXPERIMENTAL" : "PILATES") : a.tipo);

/** Funcionamento e grade: horários de cada dia com o tipo de atendimento, com adicionar e retirar. */
export function FuncionamentoModal({ onClose }) {
  const { toast } = useApp();
  const d = useCarregar(async () => {
    const [func, grade, fixos] = await Promise.all([GET("/horarios/funcionamento"), GET("/pilates/grade"), GET("/pilates/turmas/alunos-fixos")]);
    return { func, grade, fixos };
  }, []);
  const [adicionando, setAdicionando] = useState(null); // dia_semana
  const [novaHora, setNovaHora] = useState("");
  const [novoTipo, setNovoTipo] = useState("PILATES");
  const [novaDuracao, setNovaDuracao] = useState(60);
  const [retirar, setRetirar] = useState(null); // { dia, aula, fixos }
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [ampliar, setAmpliar] = useState(null); // { dia, doDia, hora, fim, novas }
  const [editFunc, setEditFunc] = useState(null); // { dia, faixas: [{abre, fecha}] }
  const topo = useRef(null);
  // Avisos e confirmações aparecem no topo da janela: rola até eles
  useEffect(() => { if (ampliar || retirar || erro) topo.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [ampliar, retirar, erro]);

  const dias = d.dados
    ? d.dados.func.filter((x) => x.dia_semana <= 5 || x.aberto).map((x) => ({ ...x, aulas: d.dados.grade.find((g) => g.dia_semana === x.dia_semana)?.aulas || [] }))
    : [];
  const gradeAtual = () => d.dados.grade.flatMap((g) => g.aulas.map((a) => ({ dia_semana: g.dia_semana, inicio: a.inicio, fim: a.fim, capacidade: a.capacidade, aceita_remarcacao: a.aceita_remarcacao, tipo: a.tipo || "PILATES", aceita_experimental: a.aceita_experimental })));
  const somaMin = (h, min) => { const [hh, mm] = h.split(":").map(Number); const t = Math.min(hh * 60 + mm + min, 23 * 60 + 59); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

  async function salvar(lista, abrirAulas) {
    setSalvando(true); setErro(null);
    try {
      const r = await PUT("/pilates/grade", lista);
      let abertas = 0;
      // Só o horário novo ganha aulas na agenda (até onde as outras aulas já estão abertas)
      if (abrirAulas) abertas = (await POST("/pilates/grade/abrir-horario", abrirAulas)).aulas_abertas;
      return { ...r, abertas };
    } finally { setSalvando(false); }
  }

  // Faixas do dia com a aula nova incluída: junta as que se tocam ou se sobrepõem
  const faixasComAula = (faixas, abre, fecha) => {
    const lista = [...faixas, { abre, fecha }].sort((a, b) => a.abre.localeCompare(b.abre));
    const r = [];
    for (const x of lista) {
      const u = r[r.length - 1];
      if (u && x.abre <= u.fecha) u.fecha = x.fecha > u.fecha ? x.fecha : u.fecha;
      else r.push({ ...x });
    }
    return r;
  };
  const textoFaixas = (fx) => (fx.length ? fx.map((f) => `${f.abre} às ${f.fecha}`).join(" e ") : "fechado");

  async function adicionar(dia, ampliarFuncionamento = false) {
    const doDia = dias.find((x) => x.dia_semana === dia);
    if (!/^\d{2}:\d{2}$/.test(novaHora)) { setErro(new Error("Escolha o horário")); return; }
    const fimAula = somaMin(novaHora, novaDuracao);
    const bate = doDia.aulas.find((a) => a.inicio < fimAula && a.fim > novaHora);
    if (bate) { setErro(new Error(`${novaHora} às ${fimAula} bate com o horário de ${bate.inicio} às ${bate.fim} da ${doDia.dia}`)); return; }
    const cabe = doDia.faixas.some((f) => novaHora >= f.abre && fimAula <= f.fecha);
    // Fora do funcionamento: a clínica decide ampliar o horário do dia
    if (!cabe && !ampliarFuncionamento) {
      setErro(null);
      setAmpliar({ dia, doDia, hora: novaHora, fim: fimAula, novas: faixasComAula(doDia.faixas, novaHora, fimAula) });
      return;
    }
    let funcionamentoAntes = null;
    try {
      if (!cabe) {
        funcionamentoAntes = d.dados.func.filter((x) => x.dia_semana <= 5).flatMap((x) => x.faixas.map((f) => ({ dia_semana: x.dia_semana, ...f })));
        const outros = funcionamentoAntes.filter((x) => x.dia_semana !== dia);
        await PUT("/horarios/funcionamento", [...outros, ...ampliar.novas.map((f) => ({ dia_semana: dia, ...f }))]);
      }
      const tipo = novoTipo === "EXPERIMENTAL" ? "PILATES" : novoTipo;
      const novo = { dia_semana: dia, inicio: novaHora, fim: fimAula, tipo, ...(tipo === "PILATES" ? { aceita_experimental: novoTipo === "EXPERIMENTAL" } : {}) };
      const r = await salvar([...gradeAtual(), novo], { dia_semana: dia, inicio: novaHora });
      toast(r.abertas
        ? `${TIPOS_GRADE[novoTipo]} às ${novaHora} adicionado(a) na ${doDia.dia}. ${r.abertas} horário(s) aberto(s) na agenda.`
        : `Horário ${novaHora} adicionado na ${doDia.dia}, mas nenhuma aula foi aberta: nas próximas semanas esse horário já está ocupado por outro atendimento na agenda (ou é feriado).`, !r.abertas);
      setAdicionando(null); setNovaHora(""); setAmpliar(null); d.recarregar();
    } catch (x) {
      // A aula não entrou: o funcionamento volta a ser o de antes
      if (funcionamentoAntes) await PUT("/horarios/funcionamento", funcionamentoAntes).catch(() => {});
      setErro(x);
    }
  }

  // Turmas mais difíceis podem deixar de receber alunos remarcados (vale na hora)
  const [mudandoRemarcacao, setMudandoRemarcacao] = useState(null);
  async function mudarRemarcacao(dia, aula, aceita) {
    setMudandoRemarcacao(`${dia.dia_semana}|${aula.inicio}`); setErro(null);
    try {
      await PATCH("/pilates/grade/remarcacao", { dia_semana: dia.dia_semana, inicio: aula.inicio, aceita });
      toast(aceita ? `${aula.inicio} de ${dia.dia} volta a receber remarcações.` : `${aula.inicio} de ${dia.dia} não recebe mais remarcações.`);
      d.recarregar();
    } catch (x) { setErro(x); } finally { setMudandoRemarcacao(null); }
  }

  async function salvarFuncionamento() {
    const dia = dias.find((x) => x.dia_semana === editFunc.dia);
    const faixas = editFunc.faixas.filter((x) => x.abre || x.fecha);
    if (faixas.some((x) => !/^\d{2}:\d{2}$/.test(x.abre) || !/^\d{2}:\d{2}$/.test(x.fecha))) { setErro(new Error("Preencha a abertura e o fechamento de cada faixa")); return; }
    if (faixas.some((x) => x.fecha <= x.abre)) { setErro(new Error("O fechamento precisa ser depois da abertura")); return; }
    const ord = [...faixas].sort((a, b) => a.abre.localeCompare(b.abre));
    if (ord.some((x, i) => i && x.abre < ord[i - 1].fecha)) { setErro(new Error(`Faixas sobrepostas na ${dia.dia}`)); return; }
    // As aulas da grade precisam continuar dentro do funcionamento
    const fora = dia.aulas.filter((a) => !ord.some((x) => a.inicio >= x.abre && a.fim <= x.fecha));
    if (fora.length) { setErro(new Error(`As aulas de ${fora.map((a) => a.inicio).join(", ")} ficariam fora do funcionamento de ${dia.dia}. Retire essas aulas antes (×) ou ajuste as faixas.`)); return; }
    const outros = d.dados.func.filter((x) => x.dia_semana <= 5 && x.dia_semana !== editFunc.dia).flatMap((x) => x.faixas.map((fx) => ({ dia_semana: x.dia_semana, ...fx })));
    const todas = [...outros, ...ord.map((x) => ({ dia_semana: editFunc.dia, abre: x.abre, fecha: x.fecha }))];
    if (!todas.length) { setErro(new Error("A clínica precisa abrir em pelo menos um dia")); return; }
    setSalvando(true); setErro(null);
    try {
      await PUT("/horarios/funcionamento", todas);
      toast(ord.length ? `Funcionamento de ${dia.dia}: ${textoFaixas(ord)}.` : `${dia.dia} agora fica fechada.`);
      setEditFunc(null); d.recarregar();
    } catch (x) { setErro(x); } finally { setSalvando(false); }
  }
  const mudarFaixa = (i, campo, v) => setEditFunc((e) => ({ ...e, faixas: e.faixas.map((x, j) => (j === i ? { ...x, [campo]: v } : x)) }));

  async function mudarExperimental(dia, aula, aceita) {
    setMudandoRemarcacao(`${dia.dia_semana}|${aula.inicio}`); setErro(null);
    try {
      await PATCH("/pilates/grade/experimental", { dia_semana: dia.dia_semana, inicio: aula.inicio, aceita });
      toast(aceita ? `${aula.inicio} de ${dia.dia} passa a receber aula experimental.` : `${aula.inicio} de ${dia.dia} não recebe mais aula experimental.`);
      d.recarregar();
    } catch (x) { setErro(x); } finally { setMudandoRemarcacao(null); }
  }

  async function confirmarRetirada() {
    const { dia, aula } = retirar;
    try {
      const lista = gradeAtual().filter((a) => !(a.dia_semana === dia.dia_semana && a.inicio === aula.inicio));
      const r = await salvar(lista, false);
      toast(`Horário ${aula.inicio} retirado da ${dia.dia}.${r.aulas_vazias_removidas ? ` ${r.aulas_vazias_removidas} aula(s) sem alunos saíram da agenda.` : ""}`);
      setRetirar(null); d.recarregar();
    } catch (x) { setErro(x); }
  }

  return (
    <Modal open onClose={onClose} title="Funcionamento e grade da clínica" subtitle="Horário de atendimento e os horários de cada dia, com o tipo de atendimento." wide>
      {d.carregando && !d.dados && <Carregando />}
      <ErroBox erro={d.erro || erro} />
      <div ref={topo} />
      {ampliar && (
        <div className="aviso-box grade-confirma">
          <div style={{ flex: 1 }}>
            <strong>{ampliar.hora} fica fora do funcionamento de {ampliar.doDia.dia} ({textoFaixas(ampliar.doDia.faixas)}).</strong>
            <p style={{ marginTop: 4 }}>O horário vai de {ampliar.hora} às {ampliar.fim}. Para incluí-lo, o funcionamento de {ampliar.doDia.dia} passa a ser <strong>{textoFaixas(ampliar.novas)}</strong>.</p>
          </div>
          <div className="modal-acoes" style={{ marginTop: 0 }}>
            <Button size="sm" variant="outline" onClick={() => setAmpliar(null)}>Voltar</Button>
            <Button size="sm" carregando={salvando} onClick={() => adicionar(ampliar.dia, true)}>Ampliar e adicionar</Button>
          </div>
        </div>
      )}
      {retirar && (
        <div className="aviso-box grade-confirma">
          <div style={{ flex: 1 }}>
            <strong>Retirar o horário {retirar.aula.inicio} de {retirar.dia.dia}?</strong>
            <p style={{ marginTop: 4 }}>
              Novas aulas deixam de ser abertas nesse horário e as aulas futuras sem alunos saem da agenda.
              {retirar.fixos.length > 0
                ? ` ${retirar.fixos.length} aluno(s) têm turma fixa nesse horário (${retirar.fixos.map((f) => f.nome_completo).join(", ")}): as aulas já marcadas continuam até você mudar a turma deles.`
                : " Ninguém tem turma fixa nesse horário."}
            </p>
          </div>
          <div className="modal-acoes" style={{ marginTop: 0 }}>
            <Button size="sm" variant="outline" onClick={() => setRetirar(null)}>Voltar</Button>
            <Button size="sm" variant="danger" carregando={salvando} onClick={confirmarRetirada}>Retirar horário</Button>
          </div>
        </div>
      )}
      {d.dados && (
        <div className="table-wrap">
          <table className="table tabela-funcionamento">
            <thead><tr><th>Dia</th><th>Funcionamento</th><th>Horários</th><th>Aceita remarcação</th><th>Aceita experimental</th></tr></thead>
            <tbody>
              {dias.map((x) => (
                <tr key={x.dia_semana}>
                  <td data-label="Dia" style={{ fontWeight: 600, textTransform: "capitalize" }}>{x.dia}</td>
                  <td data-label="Funcionamento">
                    {editFunc?.dia === x.dia_semana ? (
                      <div className="func-editar">
                        {editFunc.faixas.map((fx, i) => (
                          <div key={i} className="func-faixa">
                            <input type="time" step="300" aria-label={`Abertura ${i + 1} de ${x.dia}`} value={fx.abre} onChange={(e) => mudarFaixa(i, "abre", e.target.value)} />
                            <span>às</span>
                            <input type="time" step="300" aria-label={`Fechamento ${i + 1} de ${x.dia}`} value={fx.fecha} onChange={(e) => mudarFaixa(i, "fecha", e.target.value)} />
                            <button type="button" className="func-remover" title="Retirar esta faixa" aria-label={`Retirar faixa ${i + 1}`} onClick={() => setEditFunc((e) => ({ ...e, faixas: e.faixas.filter((_, j) => j !== i) }))}>×</button>
                          </div>
                        ))}
                        {!editFunc.faixas.length && <span className="muted">Fechado</span>}
                        <button type="button" className="btn-text func-mais" onClick={() => setEditFunc((e) => ({ ...e, faixas: [...e.faixas, { abre: "", fecha: "" }] }))}>+ Faixa</button>
                        <div className="func-acoes">
                          <Button size="sm" carregando={salvando} onClick={salvarFuncionamento}>Salvar</Button>
                          <Button size="sm" variant="text" onClick={() => { setEditFunc(null); setErro(null); }}>Voltar</Button>
                        </div>
                      </div>
                    ) : <>
                      {x.aberto ? x.faixas.map((f) => <div key={f.abre}>{f.abre} às {f.fecha}</div>) : <Chip color="cinza">Fechado</Chip>}
                      {x.dia_semana <= 5 && <button type="button" className="btn-text func-editar-btn" onClick={() => { setErro(null); setAmpliar(null); setRetirar(null); setEditFunc({ dia: x.dia_semana, faixas: x.faixas.map((fx) => ({ ...fx })) }); }}>Editar</button>}
                    </>}
                  </td>
                  <td data-label="Horários">
                    <div className="ag-tags grade-horarios">
                      {x.aulas.map((a) => (
                        <span key={a.inicio} className={`chip grade-chip grade-${tipoDaAula(a).toLowerCase()}`} title={`${TIPOS_GRADE[tipoDaAula(a)]}: ${a.inicio} às ${a.fim}`}>
                          {a.inicio}{SIGLA_TIPO[tipoDaAula(a)] && <small className="grade-tipo">{SIGLA_TIPO[tipoDaAula(a)]}</small>}
                          <button type="button" aria-label={`Retirar ${a.inicio} de ${x.dia}`} title="Retirar horário" disabled={salvando}
                            onClick={() => { setErro(null); setAdicionando(null); setRetirar({ dia: x, aula: a, fixos: d.dados.fixos.filter((f) => f.dia_semana === x.dia_semana && f.hora === a.inicio) }); }}>×</button>
                        </span>
                      ))}
                      {!x.aulas.length && adicionando !== x.dia_semana && <span className="muted">Sem horários</span>}
                      {x.dia_semana <= 5 && adicionando !== x.dia_semana && (
                        <button type="button" className="chip grade-add" onClick={() => { setErro(null); setRetirar(null); setAmpliar(null); setNovaHora(""); setNovoTipo("PILATES"); setNovaDuracao(60); setAdicionando(x.dia_semana); }}>+ Adicionar</button>
                      )}
                      {adicionando === x.dia_semana && (
                        <span className="grade-nova">
                          <select value={novoTipo} aria-label={`Tipo do novo horário de ${x.dia}`} onChange={(e) => { setNovoTipo(e.target.value); setNovaDuracao(e.target.value === "FISIOTERAPIA" || e.target.value === "AVALIACAO" ? 30 : 60); }}>
                            {Object.entries(TIPOS_GRADE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                          <input type="time" step="300" value={novaHora} onChange={(e) => setNovaHora(e.target.value)} aria-label={`Início do novo horário de ${x.dia}`} autoFocus />
                          <select value={novaDuracao} aria-label="Duração" onChange={(e) => setNovaDuracao(Number(e.target.value))}>
                            {[30, 40, 45, 50, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
                          </select>
                          <Button size="sm" carregando={salvando} onClick={() => adicionar(x.dia_semana)}>Adicionar</Button>
                          <Button size="sm" variant="text" onClick={() => { setAdicionando(null); setErro(null); setAmpliar(null); }}>Voltar</Button>
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label="Aceita remarcação">
                    <div className="ag-tags grade-horarios">
                      {x.aulas.filter((a) => tipoDaAula(a) !== "AVALIACAO" && tipoDaAula(a) !== "FISIOTERAPIA").map((a) => (
                        <label key={a.inicio} className={`chip grade-remarcacao ${a.aceita_remarcacao ? "chip-verde" : "chip-cinza"}`} title={a.aceita_remarcacao ? "Recebe alunos remarcados" : "Não recebe alunos remarcados"}>
                          <input type="checkbox" checked={!!a.aceita_remarcacao} disabled={!!mudandoRemarcacao} onChange={(e) => mudarRemarcacao(x, a, e.target.checked)} />
                          {a.inicio}
                        </label>
                      ))}
                      {!x.aulas.some((a) => (a.tipo || "PILATES") === "PILATES") && <span className="muted">—</span>}
                    </div>
                  </td>
                  <td data-label="Aceita experimental">
                    <div className="ag-tags grade-horarios">
                      {x.aulas.filter((a) => (a.tipo || "PILATES") === "PILATES").map((a) => (
                        <label key={a.inicio} className={`chip grade-remarcacao ${a.aceita_experimental ? "chip-amarelo" : "chip-cinza"}`} title={a.aceita_experimental ? "Recebe aula experimental" : "Não recebe aula experimental"}>
                          <input type="checkbox" checked={!!a.aceita_experimental} disabled={!!mudandoRemarcacao} onChange={(e) => mudarExperimental(x, a, e.target.checked)} />
                          {a.inicio}
                        </label>
                      ))}
                      {!x.aulas.some((a) => (a.tipo || "PILATES") === "PILATES") && <span className="muted">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
