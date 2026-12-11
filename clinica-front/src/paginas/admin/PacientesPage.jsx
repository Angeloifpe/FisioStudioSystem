import { useState, useEffect } from "react";
import { Icon } from "../../componentes/Icon";
import { ModalAcao } from "../../componentes/Modal";
import { Button, Carregando, Chip, ErroBox, SituacaoChip, Vazio } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { ir } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell } from "./AdminShell";
import { NovoPacienteModal, SenhaGeradaModal } from "./modais/paciente";
import { GET, POST, qs } from "../../servicos/api";
import { SITUACAO } from "../../utils/constantes";
import { chaveDia, fmtDataBR, fmtDiaCurto, fmtHora } from "../../utils/datas";
import { fmtTel } from "../../utils/formatos";

// ---------- Pacientes ----------
export function AdminPacientesPage({ query }) {
  const [busca, setBusca] = useState("");
  // Filtro: situação do paciente ou um dos primeiros atendimentos marcados
  // (AVAL_FISIO = aguardando avaliação de fisioterapia; EXPERIMENTAL = aguardando aula experimental)
  const filtroInicial = query.filtro || (query.situacao === "AGUARDANDO_AVALIACAO" ? "AVAL_FISIO" : query.situacao) || "";
  const [situacao, setSituacao] = useState(filtroInicial);
  const primeiro = situacao === "AVAL_FISIO" || situacao === "EXPERIMENTAL";
  const [termo, setTermo] = useState("");
  useEffect(() => { const t = setTimeout(() => setTermo(busca.trim().replace(/[.\-]/g, (c) => (/^\d/.test(busca.trim()) ? "" : c))), 300); return () => clearTimeout(t); }, [busca]);
  const lista = useCarregar(() => (primeiro ? null : GET(`/pacientes${qs({ busca: termo, situacao })}`)), [termo, situacao]);
  const primeiros = useCarregar(() => (primeiro ? GET(`/agendamentos/primeiros-atendimentos${qs({ tipo: situacao === "AVAL_FISIO" ? "AVALIACAO_FISIO" : "EXPERIMENTAL" })}`) : null), [situacao]);
  const listaPrimeiros = (primeiros.dados || []).filter((a) => !termo || a.nome_completo.toLowerCase().includes(termo.toLowerCase()));
  const total = primeiro ? (primeiros.dados ? listaPrimeiros.length : null) : lista.dados?.length;
  const [novo, setNovo] = useState(false);
  const [criado, setCriado] = useState(null);
  return (
    <AdminShell ativa="pacientes">
      <div className="page-title sem-titulo"><div /><div className="actions"><Button size="sm" onClick={() => setNovo(true)}>Novo paciente</Button></div></div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div className="input-wrap" style={{ flex: 1, minWidth: 240, maxWidth: 420 }}><Icon.Search /><input style={{ border: "none", outline: "none", flex: 1, marginLeft: 8, fontSize: 14 }} placeholder="Buscar por nome ou CPF..." value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <select className="select-inline" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
          <option value="">Todas as situações</option>
          <option value="AVAL_FISIO">Aguardando avaliação de fisioterapia</option>
          <option value="EXPERIMENTAL">Aguardando aula experimental</option>
          {Object.entries(SITUACAO).filter(([k]) => k !== "AGUARDANDO_AVALIACAO").map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
        </select>
      </div>
      {primeiro ? <TabelaPrimeiros carregando={primeiros} lista={listaPrimeiros} experimental={situacao === "EXPERIMENTAL"} /> : (
      <div className="card table-wrap pacientes-card">
        <ErroBox erro={lista.erro} onTentar={lista.recarregar} />
        {lista.carregando && !lista.dados && <Carregando />}
        {lista.dados && lista.dados.length === 0 && <Vazio>Nenhum paciente encontrado.</Vazio>}
        {lista.dados && lista.dados.length > 0 && (
          <table className="table">
            <thead><tr><th>Nome</th><th>Situação</th><th>Matriculado para</th><th>Telefone</th><th>Cadastro</th></tr></thead>
            <tbody>
              {lista.dados.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => ir(`#/admin/pacientes/${p.id}`)}>
                  <td data-label="Nome" style={{ fontWeight: 600 }}>{p.nome_completo}<div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{p.email}</div></td>
                  <td data-label="Situação"><SituacaoChip situacao={p.situacao} />{p.nova_avaliacao_pedida_em && <div style={{ marginTop: 4 }}><Chip color="amarelo">Pediu nova avaliação</Chip></div>}</td>
                  <td data-label="Matriculado para"><div className="ag-tags">{p.liberado_pilates && <Chip color="roxo">Pilates</Chip>}{p.liberado_fisioterapia && <Chip color="azul">Fisioterapia</Chip>}{!p.liberado_pilates && !p.liberado_fisioterapia && <span className="muted">—</span>}</div></td>
                  <td data-label="Telefone">{fmtTel(p.telefone)}</td>
                  <td data-label="Cadastro">{fmtDataBR(chaveDia(p.criado_em))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )}
      {novo && <NovoPacienteModal onClose={(r, ok) => { setNovo(false); if (ok) { setCriado(r); lista.recarregar(); } }} />}
      <SenhaGeradaModal senha={criado} titulo="Paciente cadastrado" onClose={() => setCriado(null)}>
        {criado && <Button onClick={() => ir(`#/admin/pacientes/${criado.id}`)}>Abrir ficha</Button>}
      </SenhaGeradaModal>
    </AdminShell>
  );
}

/** Pacientes com avaliação de fisioterapia ou aula experimental marcada, com o pagamento (pago / não pago). */
export function TabelaPrimeiros({ carregando, lista, experimental, onMudou }) {
  const { toast } = useApp();
  const [mudando, setMudando] = useState(null);
  const [naoPago, setNaoPago] = useState(null);
  const [escolhendo, setEscolhendo] = useState(null); // id com as opções Pago / Não pago abertas
  const pago = (a) => !!(a.pagamento_confirmado_em || a.pago_em);
  async function marcarPago(a) {
    setMudando(a.id);
    try {
      await POST(`/agendamentos/${a.id}/confirmar-pagamento`);
      toast(`${a.nome_completo}: pago. O horário entra em Atendimentos e fica confirmado para o paciente.`);
      setEscolhendo(null); carregando.recarregar(); onMudou && onMudou();
    } catch (x) { toast(x.message, true); } finally { setMudando(null); }
  }
  return (
    <div className="card table-wrap pacientes-card">
      <ErroBox erro={carregando.erro} onTentar={carregando.recarregar} />
      {carregando.carregando && !carregando.dados && <Carregando />}
      {carregando.dados && lista.length === 0 && <Vazio>{experimental ? "Nenhuma aula experimental marcada." : "Nenhuma avaliação de fisioterapia marcada."}</Vazio>}
      {lista.length > 0 && (
        <table className="table">
          <thead><tr><th>Nome</th><th>{experimental ? "Aula experimental" : "Avaliação"}</th><th>Pagamento</th><th>Telefone</th></tr></thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id} className="clickable" onClick={() => ir(`#/admin/pacientes/${a.paciente_id}`)}>
                <td data-label="Nome" style={{ fontWeight: 600 }}>{a.nome_completo}<div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{a.email}</div></td>
                <td data-label={experimental ? "Aula experimental" : "Avaliação"}>{fmtDiaCurto(a.inicio)} às {fmtHora(a.inicio)}</td>
                <td data-label="Pagamento" onClick={(e) => e.stopPropagation()}>
                  {/* Registrar pagamento abre Pago / Não pago; pago, mostra o status e Alterar */}
                  <div className="pagto-cel">
                    {escolhendo === a.id ? (
                      <div className="presenca-opcoes" role="group" aria-label="Registrar pagamento">
                        {!pago(a) && <button type="button" className="acao-presenca" disabled={mudando === a.id} onClick={() => marcarPago(a)}><span aria-hidden="true">✓</span>Pago</button>}
                        <button type="button" className="acao-presenca falta" onClick={() => { setEscolhendo(null); setNaoPago(a); }}><span aria-hidden="true">✕</span>Não pago</button>
                        <Button size="sm" variant="text" onClick={() => setEscolhendo(null)}>Voltar</Button>
                      </div>
                    ) : pago(a) ? (
                      <><Chip color="verde">Pago{a.pagamento_escolhido === "PIX" ? " (Pix)" : ""}</Chip><Button size="sm" variant="text" onClick={() => setEscolhendo(a.id)}>Alterar</Button></>
                    ) : (
                      <>
                        <Button size="sm" variant="text" onClick={() => setEscolhendo(a.id)}>Registrar pagamento</Button>
                        {a.pagamento_escolhido && <span className="muted pagto-forma">{a.pagamento_escolhido === "PIX" ? "Pix: conferir o comprovante" : "Vai pagar na clínica"}</span>}
                      </>
                    )}
                  </div>
                </td>
                <td data-label="Telefone">{fmtTel(a.telefone)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ModalAcao open={!!naoPago} onClose={(r, ok) => { setNaoPago(null); if (ok) { carregando.recarregar(); onMudou && onMudou(); } }}
        title="Marcar como não pago" textoBotao="Cancelar o horário" variante="danger-outline"
        subtitle={naoPago ? `${naoPago.nome_completo} · ${fmtDiaCurto(naoPago.inicio)} às ${fmtHora(naoPago.inicio)}` : ""}
        acao={() => POST(`/agendamentos/${naoPago.id}/cancelar-sem-pagamento`)}
        sucesso="Horário cancelado por não efetuação do pagamento. O paciente pode marcar de novo.">
        <p style={{ fontSize: 14 }}>O horário será <strong>cancelado por não efetuação do pagamento</strong> e a vaga fica livre. O paciente vê o aviso na Home e pode marcar uma nova {experimental ? "aula experimental" : "avaliação de fisioterapia"}.</p>
      </ModalAcao>
    </div>
  );
}

/** No Painel: pacientes que marcaram avaliação de fisioterapia ou aula experimental. */
export function PrimeirosPainel({ experimental, onMudou }) {
  const primeiros = useCarregar(() => GET(`/agendamentos/primeiros-atendimentos${qs({ tipo: experimental ? "EXPERIMENTAL" : "AVALIACAO_FISIO" })}`), [experimental]);
  return (
    <>
      <div className="painel-barra"><span className="muted painel-nota">{experimental ? "Aulas experimentais marcadas" : "Avaliações de fisioterapia marcadas"}{primeiros.dados ? ` · ${primeiros.dados.length}` : ""}. Confirme o pagamento ou marque como não pago.</span></div>
      <div className="painel-tabela painel-primeiros"><TabelaPrimeiros carregando={primeiros} lista={primeiros.dados || []} experimental={experimental} onMudou={onMudou} /></div>
    </>
  );
}
