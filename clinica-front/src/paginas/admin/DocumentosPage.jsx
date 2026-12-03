import { useEffect, useRef, useState } from "react";
import { Button, Carregando, ErroBox } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { GET, POST, PUT } from "../../servicos/api";
import { PROFISSIONAL, SITUACAO } from "../../utils/constantes";
import { fmtDataBR } from "../../utils/datas";
import { fmtCPF, hojeISO } from "../../utils/formatos";
import { AdminShell } from "./AdminShell";

// ===========================================================================
// Documentos: evolução, contratos e termos do paciente (igual ao Figma, /Documentos)
//
// Salvos no banco (tabela documentos, rota /documentos): "Salvar rascunho" guarda
// o rascunho; "Gerar PDF" marca o documento como gerado e abre a impressão do
// navegador ("Salvar como PDF"). O Histórico lista os documentos do paciente.
// Ainda não há texto oficial dos termos e contratos: a pré-visualização mostra
// linhas no lugar do texto-modelo.
// ===========================================================================
export const TIPOS_DOCUMENTO = [
  { key: "evolucao", api: "EVOLUCAO", nome: "Evolução", sub: "Registro de cada sessão" },
  { key: "contrato-regras", api: "CONTRATO_REGRAS", nome: "Contrato de regras", sub: "Regras de uso da clínica", titulo: "Contrato de regras de uso da clínica" },
  { key: "contrato-distrato", api: "CONTRATO_DISTRATO", nome: "Contrato de distrato", sub: "Encerramento do contrato", titulo: "Contrato de distrato" },
  { key: "termo", api: "TERMO_CONSENTIMENTO", nome: "Termo de consentimento", sub: "Consentimento livre e esclarecido", titulo: "Termo de consentimento livre e esclarecido", tituloDoc: "Termo de Consentimento Livre e Esclarecido" },
  { key: "autorizacao-foto", api: "AUTORIZACAO_FOTO", nome: "Autorização de foto", sub: "Uso de imagem do paciente", titulo: "Autorização de uso de imagem", tituloDoc: "Autorização de Uso de Imagem" },
];
export const tipoPorApi = (api) => TIPOS_DOCUMENTO.find((t) => t.api === api);

const APARELHOS = ["Cadilac", "Chair", "Wall Unit", "Reformer", "Barrel", "Mat (solo)"];
const LOCAIS = ["MMSS", "MMII", "Coluna"];
const AUTORIZACOES = ["Avaliação fisioterapêutica", "Atendimento de fisioterapia", "Aulas de pilates", "Uso dos dados de saúde para o tratamento (LGPD)"];

const AVISO_EVOLUCAO = "Evolução conforme a Resolução COFFITO nº 414/2012: data, descrição da sessão e nome completo e nº do CREFITO do fisioterapeuta.";
const AVISO_MODELO = "Termos e contratos usam o texto-modelo da clínica. Revise o conteúdo antes de gerar o PDF.";

function evolucaoVazia() {
  return {
    data: hojeISO(), modalidade: "PILATES", chegou: "sem", observacoes: "", apos: "sem", assinar: true,
    aparelhos: APARELHOS.map((nome) => ({ nome, locais: [], along: false, fort: false, obs: "" })),
  };
}
function termoVazio(tipo) {
  return {
    data: hojeISO(), cidade: PROFISSIONAL.cidade, menor: false, respNome: "", respCpf: "", respParentesco: "",
    autoriza: tipo === "termo" ? [...AUTORIZACOES] : [], assinatura: "impresso",
  };
}
const vazio = (tipo) => (tipo === "evolucao" ? evolucaoVazia() : termoVazio(tipo));
const docEmBranco = (tipo, pid) => ({ tipo, pid, id: null, status: null, geradoEm: null, dados: vazio(tipo) });
/** Documento vindo da API → estado da tela. */
function docDaApi(r) {
  const tipo = tipoPorApi(r.tipo).key;
  return { tipo, pid: r.paciente_id, id: r.id, status: r.status, geradoEm: r.gerado_em, dados: { ...vazio(tipo), ...r.dados, data: String(r.data_documento).slice(0, 10) } };
}

function iniciais(nome) {
  const p = (nome || "").trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}

export function AdminDocumentosPage({ query }) {
  const { toast } = useApp();
  const pacientes = useCarregar(() => GET("/pacientes"), []);
  // Documento aberto: tipo + paciente + dados mudam juntos (o formulário de um
  // tipo nunca recebe os dados de outro)
  const [doc, setDoc] = useState(() => docEmBranco(TIPOS_DOCUMENTO.some((x) => x.key === query.tipo) ? query.tipo : "evolucao", query.paciente || ""));
  const { tipo, pid, dados } = doc;
  const setDados = (fn) => setDoc((d) => ({ ...d, dados: typeof fn === "function" ? fn(d.dados) : fn }));
  const [abrindo, setAbrindo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [previaMobile, setPreviaMobile] = useState(false);
  const pedido = useRef(0);

  const info = TIPOS_DOCUMENTO.find((t) => t.key === tipo);
  const paciente = (pacientes.dados || []).find((p) => p.id === pid) || null;

  /** Abre o rascunho mais recente deste documento para o paciente (ou um em branco). */
  async function abrir(t, p) {
    const n = ++pedido.current;
    setDoc(docEmBranco(t, p)); setErro(null);
    if (!p) return;
    setAbrindo(true);
    try {
      const api = TIPOS_DOCUMENTO.find((x) => x.key === t).api;
      const lista = await GET(`/documentos?paciente_id=${p}&tipo=${api}&status=RASCUNHO`);
      if (lista.length && n === pedido.current) {
        const r = await GET(`/documentos/${lista[0].id}`);
        if (n === pedido.current) setDoc(docDaApi(r));
      }
    } catch (x) { if (n === pedido.current) setErro(x); } finally { if (n === pedido.current) setAbrindo(false); }
  }
  const setTipo = (t) => abrir(t, pid);
  const setPid = (p) => abrir(tipo, p);

  // Abrir pelo Histórico (?doc=id) ou o rascunho do paciente/tipo do endereço
  useEffect(() => {
    if (query.doc) {
      const n = ++pedido.current;
      setAbrindo(true);
      GET(`/documentos/${query.doc}`)
        .then((r) => { if (n === pedido.current) setDoc(docDaApi(r)); })
        .catch((x) => { if (n === pedido.current) setErro(x); })
        .finally(() => { if (n === pedido.current) setAbrindo(false); });
    } else if (pid) abrir(tipo, pid);
  }, [query.doc]);

  // Primeiro paciente liberado da lista quando nenhum foi escolhido
  useEffect(() => {
    if (!pid && !query.doc && pacientes.dados?.length) setPid((pacientes.dados.find((p) => p.situacao === "LIBERADO") || pacientes.dados[0]).id);
  }, [pacientes.dados]);

  const muda = (campo, valor) => setDados((d) => ({ ...d, [campo]: valor }));

  /** Grava no banco (cria na primeira vez). Devolve true se deu certo. */
  async function gravar(gerar) {
    if (!paciente) { toast("Escolha o paciente", true); return false; }
    setSalvando(true);
    try {
      const corpo = { data_documento: dados.data, dados, gerar };
      const r = doc.id ? await PUT(`/documentos/${doc.id}`, corpo) : await POST("/documentos", { ...corpo, paciente_id: pid, tipo: info.api });
      setDoc((d) => (d.pid === pid && d.tipo === tipo ? { ...d, id: r.id, status: r.status, geradoEm: r.gerado_em } : d));
      return true;
    } catch (x) { toast(x.message, true); return false; } finally { setSalvando(false); }
  }
  async function salvarRascunho() { if (await gravar(false)) toast(doc.status === "GERADO" ? "Documento atualizado" : "Rascunho salvo"); }
  async function gerarPdf() {
    if (!(await gravar(true))) return;
    const titulo = document.title;
    document.title = `${info.nome} - ${paciente.nome_completo} - ${fmtDataBR(dados.data)}`;
    window.print();
    document.title = titulo;
  }
  /** Depois de gerar, começa um documento novo do mesmo tipo (ex.: a evolução da próxima sessão). */
  const novoDocumento = () => setDoc(docEmBranco(tipo, pid));

  const rotuloStatus = doc.status === "GERADO" ? `Gerado em ${fmtDataBR(doc.geradoEm)}` : "Rascunho";
  const textoSalvar = doc.status === "GERADO" ? "Salvar alterações" : "Salvar rascunho";
  const folha = abrindo ? <Carregando texto="Abrindo documento..." /> : <FolhaDocumento tipo={tipo} dados={dados} paciente={paciente} />;
  const acoes = (
    <div className="doc-acoes">
      {doc.status === "GERADO" && <Button variant="text" onClick={novoDocumento}>Novo documento</Button>}
      <Button variant="outline" carregando={salvando} onClick={salvarRascunho}>{textoSalvar}</Button>
      <Button carregando={salvando} onClick={gerarPdf}>Gerar PDF</Button>
    </div>
  );

  return (
    <AdminShell ativa="documentos">
      {previaMobile ? (
        <div className="doc-previa-mobile">
          <div className="page-title">
            <div>
              <h1>{tituloFolha(tipo, dados)}</h1>
              <p>{rotuloStatus} · {paciente?.nome_completo || "sem paciente"} · {fmtDataBR(dados.data)}</p>
            </div>
          </div>
          <div className="doc-fundo">{folha}</div>
          <div className="doc-acoes-mobile">
            <Button size="lg" carregando={salvando} onClick={gerarPdf}>Gerar PDF</Button>
            <Button size="lg" variant="outline" onClick={() => setPreviaMobile(false)}>Voltar para editar</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="page-title doc-titulo">
            <div><h1>Documentos</h1><p className="page-desc">Gere evolução, contratos e termos do paciente em PDF. O Histórico guarda os já feitos.</p></div>
            <div className="actions">
              <button type="button" className="btn btn-primary btn-sm doc-btn-previa" onClick={() => { setPreviaMobile(true); window.scrollTo(0, 0); }}>Pré-visualizar</button>
              <a className="btn btn-outline btn-sm" href={pid ? `#/admin/evolucao?paciente=${pid}` : "#/admin/evolucao"}>Histórico</a>
            </div>
          </div>

          {/* Celular: tipos de documento em abas que rolam para o lado */}
          <div className="doc-abas" role="tablist">
            {TIPOS_DOCUMENTO.map((t) => (
              <button key={t.key} role="tab" aria-selected={tipo === t.key} className={tipo === t.key ? "ativo" : ""} onClick={() => setTipo(t.key)}>{t.nome}</button>
            ))}
          </div>
          <div className="doc-aviso doc-aviso-mobile"><span className="doc-aviso-i">i</span><p>{tipo === "evolucao" ? AVISO_EVOLUCAO : AVISO_MODELO}</p></div>

          <div className="doc-colunas">
            <div className="card doc-card doc-tipos">
              <h3 className="doc-card-titulo">Tipo de documento</h3>
              <div className="doc-lista">
                {TIPOS_DOCUMENTO.map((t) => (
                  <button key={t.key} className={`doc-tipo ${tipo === t.key ? "ativo" : ""}`} onClick={() => setTipo(t.key)}>
                    <img src={tipo === t.key ? "img/documento-ativo.svg" : "img/documento.svg"} width="36" height="36" alt="" />
                    <span><strong>{t.nome}</strong><small>{t.sub}</small></span>
                  </button>
                ))}
              </div>
              <div className="doc-aviso"><span className="doc-aviso-i">i</span><p>{tipo === "evolucao" ? AVISO_EVOLUCAO : AVISO_MODELO}</p></div>
            </div>

            <div className="card doc-card doc-form">
              <h3 className="doc-card-titulo">{tipo === "evolucao" ? "Evolução da sessão" : info.titulo}</h3>
              <ErroBox erro={pacientes.erro} onTentar={pacientes.recarregar} />
              <ErroBox erro={erro} onTentar={() => abrir(tipo, pid)} />
              {pacientes.carregando ? <Carregando /> : <SeletorPaciente pacientes={pacientes.dados || []} valor={pid} onChange={setPid} paciente={paciente} />}
              {abrindo ? <Carregando texto="Abrindo documento..." /> : tipo === "evolucao"
                ? <FormEvolucao d={dados} muda={muda} setDados={setDados} />
                : <FormTermo tipo={tipo} d={dados} muda={muda} />}
              {acoes}
            </div>

            <div className="card doc-card doc-previa">
              <div className="doc-previa-topo"><h3 className="doc-card-titulo">Pré-visualização</h3><span className={`chip ${doc.status === "GERADO" ? "chip-verde" : "chip-cinza"}`}>{rotuloStatus}</span></div>
              <div className="doc-fundo">{folha}</div>
            </div>
          </div>

          <div className="doc-acoes-mobile doc-acoes-form-mobile">
            <Button size="lg" carregando={salvando} onClick={gerarPdf}>Gerar PDF</Button>
            <Button size="lg" variant="outline" carregando={salvando} onClick={salvarRascunho}>{textoSalvar}</Button>
            {doc.status === "GERADO" && <Button size="lg" variant="text" onClick={novoDocumento}>Novo documento</Button>}
          </div>
        </>
      )}

      {/* Só aparece na impressão / PDF */}
      <div className="doc-impressao" aria-hidden="true"><FolhaDocumento tipo={tipo} dados={dados} paciente={paciente} /></div>
    </AdminShell>
  );
}

// ---------- Paciente: caixa com avatar, nome e situação (select nativo por cima) ----------
function SeletorPaciente({ pacientes, valor, onChange, paciente }) {
  const [rotulo, cor] = paciente ? SITUACAO[paciente.situacao] || [paciente.situacao, "cinza"] : [];
  return (
    <div className="field">
      <label htmlFor="doc-paciente">Paciente</label>
      <div className="doc-paciente">
        {paciente ? (
          <span className="doc-paciente-info">
            <span className="doc-paciente-av">{iniciais(paciente.nome_completo)}</span>
            <strong>{paciente.nome_completo}</strong>
            <span className={`chip chip-${cor}`}>{rotulo}</span>
          </span>
        ) : <span className="doc-paciente-vazio">Escolha um paciente…</span>}
        <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <select id="doc-paciente" value={valor} onChange={(e) => onChange(e.target.value)}>
          <option value="">Escolha um paciente…</option>
          {pacientes.map((p) => <option key={p.id} value={p.id}>{p.nome_completo}</option>)}
        </select>
      </div>
    </div>
  );
}

function Radio({ nome, valor, atual, onChange, children }) {
  return <label className="doc-opcao"><input type="radio" name={nome} checked={atual === valor} onChange={() => onChange(valor)} />{children}</label>;
}

// ---------- Formulário da evolução ----------
function FormEvolucao({ d, muda, setDados }) {
  const mudaAparelho = (i, campo, valor) =>
    setDados((x) => ({ ...x, aparelhos: x.aparelhos.map((a, j) => (j === i ? { ...a, [campo]: valor } : a)) }));
  const alternaLocal = (i, local) => {
    const a = d.aparelhos[i];
    mudaAparelho(i, "locais", a.locais.includes(local) ? a.locais.filter((l) => l !== local) : LOCAIS.filter((l) => l === local || a.locais.includes(l)));
  };
  return (
    <>
      <div className="doc-linha2">
        <div className="field"><label htmlFor="doc-data">Data da sessão</label><input id="doc-data" type="date" value={d.data} onChange={(e) => muda("data", e.target.value)} /></div>
        <div className="field">
          <label>Modalidade</label>
          <div className="doc-segmentado" role="radiogroup" aria-label="Modalidade">
            {[["PILATES", "Pilates"], ["FISIOTERAPIA", "Fisioterapia"]].map(([v, t]) => (
              <button key={v} type="button" role="radio" aria-checked={d.modalidade === v} className={d.modalidade === v ? "ativo" : ""} onClick={() => muda("modalidade", v)}>{t}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="doc-grupo">
        <span className="doc-rotulo">Paciente chegou</span>
        <div className="doc-opcoes">
          <Radio nome="chegou" valor="sem" atual={d.chegou} onChange={(v) => muda("chegou", v)}>Sem queixas</Radio>
          <Radio nome="chegou" valor="com" atual={d.chegou} onChange={(v) => muda("chegou", v)}>Com queixas</Radio>
        </div>
      </div>

      <div className="doc-grupo">
        <span className="doc-rotulo">Foi realizado</span>
        <div className="doc-aparelhos">
          <div className="doc-ap-cab" aria-hidden="true"><span>Aparelho</span><span>Locais</span><span className="c">Along.</span><span className="c">Fort.</span><span>Obs.</span></div>
          {d.aparelhos.map((a, i) => (
            <div key={a.nome} className="doc-ap-linha">
              <strong className="doc-ap-nome">{a.nome}</strong>
              <div className="doc-ap-locais">
                {LOCAIS.map((l) => (
                  <button key={l} type="button" aria-pressed={a.locais.includes(l)} className={a.locais.includes(l) ? "ativo" : ""} onClick={() => alternaLocal(i, l)}>{l}</button>
                ))}
              </div>
              <label className="doc-ap-check c" title="Alongamento"><input type="checkbox" aria-label={`Alongamento: ${a.nome}`} checked={a.along} onChange={(e) => mudaAparelho(i, "along", e.target.checked)} /><span>Along.</span></label>
              <label className="doc-ap-check c" title="Fortalecimento"><input type="checkbox" aria-label={`Fortalecimento: ${a.nome}`} checked={a.fort} onChange={(e) => mudaAparelho(i, "fort", e.target.checked)} /><span>Fort.</span></label>
              <input className="doc-ap-obs" placeholder="—" aria-label={`Observação de ${a.nome}`} value={a.obs} onChange={(e) => mudaAparelho(i, "obs", e.target.value)} />
            </div>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="doc-obs">Observações</label>
        <textarea id="doc-obs" className="doc-textarea" placeholder="Observações da sessão (opcional)" value={d.observacoes} onChange={(e) => muda("observacoes", e.target.value)} />
      </div>

      <div className="doc-grupo">
        <span className="doc-rotulo">Após a sessão, o paciente relatou</span>
        <div className="doc-opcoes">
          <Radio nome="apos" valor="sem" atual={d.apos} onChange={(v) => muda("apos", v)}>Permanece sem queixas</Radio>
          <Radio nome="apos" valor="relatou" atual={d.apos} onChange={(v) => muda("apos", v)}>Relatou algo</Radio>
        </div>
      </div>

      <label className="doc-caixa-check">
        <input type="checkbox" checked={d.assinar} onChange={(e) => muda("assinar", e.target.checked)} />
        <span><strong>Assinar com nome completo e nº do CREFITO</strong><small>{PROFISSIONAL.nome} · {PROFISSIONAL.cargo} · {PROFISSIONAL.crefito}</small></span>
      </label>
    </>
  );
}

// ---------- Formulário de termos e contratos ----------
function FormTermo({ tipo, d, muda }) {
  const alterna = (item) => muda("autoriza", d.autoriza.includes(item) ? d.autoriza.filter((x) => x !== item) : AUTORIZACOES.filter((x) => x === item || d.autoriza.includes(x)));
  return (
    <>
      <div className="doc-linha2">
        <div className="field"><label htmlFor="doc-data">Data do termo</label><input id="doc-data" type="date" value={d.data} onChange={(e) => muda("data", e.target.value)} /></div>
        <div className="field"><label htmlFor="doc-cidade">Cidade/UF</label><input id="doc-cidade" value={d.cidade} onChange={(e) => muda("cidade", e.target.value)} /></div>
      </div>

      <label className="doc-caixa-check">
        <input type="checkbox" checked={d.menor} onChange={(e) => muda("menor", e.target.checked)} />
        <span><strong>Paciente menor de idade ou com responsável legal</strong><small>Ao marcar, pedimos nome, CPF e parentesco do responsável.</small></span>
      </label>
      {d.menor && (
        <div className="doc-responsavel">
          <div className="field"><label htmlFor="doc-resp-nome">Nome do responsável</label><input id="doc-resp-nome" value={d.respNome} onChange={(e) => muda("respNome", e.target.value)} /></div>
          <div className="doc-linha2">
            <div className="field"><label htmlFor="doc-resp-cpf">CPF do responsável</label><input id="doc-resp-cpf" inputMode="numeric" value={d.respCpf} onChange={(e) => muda("respCpf", e.target.value)} /></div>
            <div className="field"><label htmlFor="doc-resp-par">Parentesco</label><input id="doc-resp-par" placeholder="Ex.: mãe, pai" value={d.respParentesco} onChange={(e) => muda("respParentesco", e.target.value)} /></div>
          </div>
        </div>
      )}

      {tipo === "termo" && (
        <div className="doc-grupo">
          <span className="doc-rotulo">O termo autoriza</span>
          <div className="doc-checks">
            {AUTORIZACOES.map((a) => <label key={a} className="doc-opcao"><input type="checkbox" checked={d.autoriza.includes(a)} onChange={() => alterna(a)} />{a}</label>)}
          </div>
        </div>
      )}

      <div className="doc-grupo">
        <span className="doc-rotulo">Como será assinado</span>
        <div className="doc-opcoes">
          <Radio nome="assinatura" valor="impresso" atual={d.assinatura} onChange={(v) => muda("assinatura", v)}>Impresso, na clínica</Radio>
          <Radio nome="assinatura" valor="online" atual={d.assinatura} onChange={(v) => muda("assinatura", v)}>Link para assinar online</Radio>
        </div>
      </div>
    </>
  );
}

// ---------- Folha A4 (pré-visualização e impressão) ----------
/** Topo da folha: logo da clínica e quem atende, nas cores do tema. */
function CabecalhoFolha() {
  return (
    <div className="doc-folha-cab">
      <img src="img/logo-circular.png" alt="" />
      <div>
        <strong>FisioStudio</strong>
        <span>Fisioterapia e Pilates</span>
      </div>
      <div className="doc-folha-cab-prof">
        <span>{PROFISSIONAL.nome}</span>
        <span>{PROFISSIONAL.cargo} · {PROFISSIONAL.crefito}</span>
      </div>
    </div>
  );
}

function RodapeFolha() {
  return <div className="doc-folha-rodape">FisioStudio · Fisioterapia e Pilates · {PROFISSIONAL.cidade}</div>;
}

function tituloFolha(tipo, d) {
  if (tipo === "evolucao") return d.modalidade === "FISIOTERAPIA" ? "Evolução da Fisioterapia" : "Evolução do Pilates";
  const t = TIPOS_DOCUMENTO.find((x) => x.key === tipo);
  return t.tituloDoc || t.titulo;
}

const marca = (v) => (v ? "( X )" : "(  )");
// Linhas no lugar do texto-modelo (ainda não definido pela clínica), como no Figma
const LINHAS_TEXTO = [[100, 99, 99, 93, 99, 83], [99, 97, 99, 73], [99, 99, 87]];

function FolhaDocumento({ tipo, dados: d, paciente }) {
  const nome = paciente?.nome_completo || "—";
  if (tipo === "evolucao") {
    if (!d.aparelhos) return null;
    return (
      <div className="doc-folha">
        <CabecalhoFolha />
        <p className="doc-folha-titulo">{tituloFolha(tipo, d)}</p>
        <p className="doc-folha-forte">Data: {fmtDataBR(d.data)}</p>
        <p className="doc-folha-forte">Paciente: {nome}</p>
        <p>Paciente chegou: ( X ) {d.chegou === "sem" ? "sem queixas" : "com queixas"}</p>
        <p className="doc-folha-negrito">Foi realizado:</p>
        <table className="doc-folha-tabela">
          <thead><tr><th>Aparelho</th><th>Locais</th><th>Along.</th><th>Fortalec.</th><th>Obs.</th></tr></thead>
          <tbody>
            {d.aparelhos.map((a) => (
              <tr key={a.nome}><td>{a.nome}</td><td>{a.locais.length ? a.locais.join(" · ") : "—"}</td><td>{marca(a.along)}</td><td>{marca(a.fort)}</td><td>{a.obs}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="doc-folha-suave">Observações: {d.observacoes ? <span className="doc-folha-texto">{d.observacoes}</span> : "_____________________________"}</p>
        <p>Após sessão cliente relatou: ( X ) {d.apos === "sem" ? "Permanece sem queixas" : "Relatou algo"}</p>
        {d.assinar && (
          <div className="doc-folha-assinatura">
            <span className="forte">{PROFISSIONAL.nome}</span><span>{PROFISSIONAL.cargo}</span><span className="suave">{PROFISSIONAL.crefito}</span>
          </div>
        )}
        <RodapeFolha />
      </div>
    );
  }
  if (!d.autoriza) return null;
  return (
    <div className="doc-folha">
      <CabecalhoFolha />
      <p className="doc-folha-titulo">{tituloFolha(tipo, d)}</p>
      <p className="doc-folha-forte">Paciente: {nome}{"   ·   "}CPF: {paciente ? fmtCPF(paciente.cpf) : "000.000.000-00"}</p>
      {d.menor && <p className="doc-folha-forte">Responsável legal: {d.respNome || "—"}{d.respParentesco ? ` (${d.respParentesco})` : ""}{"   ·   "}CPF: {d.respCpf || "—"}</p>}
      {LINHAS_TEXTO.map((bloco, i) => (
        <div key={i} className="doc-folha-bloco">{bloco.map((w, j) => <span key={j} className="doc-folha-linha" style={{ width: `${w}%` }} />)}</div>
      ))}
      {tipo === "termo" && d.autoriza.length > 0 && (
        <div className="doc-folha-lista">{d.autoriza.map((a) => <p key={a}>( X ) {a}</p>)}</div>
      )}
      <p>Local e data: {d.cidade}, {fmtDataBR(d.data)}</p>
      <div className="doc-folha-assinaturas">
        <div><span className="traco" /><small>{d.menor ? "Responsável legal" : "Paciente ou responsável legal"}</small></div>
        <div><span className="traco" /><small>{PROFISSIONAL.nome} · {PROFISSIONAL.crefito}</small></div>
      </div>
      <RodapeFolha />
    </div>
  );
}
