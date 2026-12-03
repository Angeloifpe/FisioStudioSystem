import { useState } from "react";
import { ModalAcao } from "../../componentes/Modal";
import { Button, Carregando, Chip, ErroBox, ModChip, Vazio } from "../../componentes/basicos";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell, ChipPrazo } from "./AdminShell";
import { GET, POST } from "../../servicos/api";
import { PARA, nomeAvaliacao } from "../../utils/constantes";
import { fmtQuando, fmtRelativo } from "../../utils/datas";

// ---------- Pedidos: cancelamentos e remarcações feitos pelos pacientes ----------
// O paciente cancela ou remarca direto; o sistema só registra e a clínica acompanha aqui.
function Atendimento({ c }) {
  return c.avaliacao_para ? <Chip color="amarelo">{nomeAvaliacao(c.avaliacao_para)}</Chip> : <ModChip mod={c.modalidade} experimental={c.experimental} />;
}

// A clínica pode aceitar a justificativa de uma aula/sessão que contou como dada (até 30 dias)
const podeLiberar = (c) => c.cancelado_fora_do_prazo && !c.remarcado && !c.reposicao_de && !c.experimental && c.modalidade !== "AVALIACAO"
  && Date.now() < new Date(c.inicio).getTime() + 30 * 24 * 3600 * 1000;

function TabelaPedidos({ titulo, lista, vazio, remarcacao, onLiberar }) {
  return (
    <div className="card pedidos-card">
      <div className="secao-titulo"><h3 style={{ fontSize: 20 }}>{titulo}</h3><Chip color="lilas">{lista.length}</Chip></div>
      {lista.length === 0 ? <div className="pedidos-vazio"><Vazio>{vazio}</Vazio></div> : (
        <div className="table-wrap pedidos-rolagem">
        <table className="table pedidos-tabela">
          <colgroup><col className="c-pac" /><col className="c-hor" /><col className="c-sit" /><col className="c-mot" /></colgroup>
          <thead><tr><th>Paciente</th><th>Horário</th><th>Situação</th><th>Motivo</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id}>
                <td data-label="Paciente"><div className="pedido-cel"><strong>{c.nome_completo}</strong><Atendimento c={c} /></div></td>
                <td data-label="Horário"><div className="pedido-cel">
                  {remarcacao
                    ? <><span className="pedido-antigo">{fmtQuando(c.inicio)}</span><span className="pedido-novo">{fmtQuando(c.novo_inicio)}</span></>
                    : <span>{fmtQuando(c.inicio)}</span>}
                </div></td>
                <td data-label="Situação"><div className="pedido-cel">
                  <ChipPrazo a={c} />
                  {!remarcacao && podeLiberar(c) && <button type="button" className="btn-text" onClick={() => onLiberar(c)}>Liberar remarcação</button>}
                </div></td>
                <td data-label="Motivo"><div className="pedido-cel"><span>{c.motivo_cancelamento || "—"}</span><small className="muted">{fmtRelativo(c.cancelamento_solicitado_em)}</small></div></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}

export function AdminPedidosPage() {
  const recentes = useCarregar(() => GET("/agendamentos/cancelamentos-recentes?dias=30"), []);
  const [filtro, setFiltro] = useState("todos");
  const [liberar, setLiberar] = useState(null);
  const lista = (recentes.dados || []).filter((c) => filtro === "todos" || (filtro === "fora" ? c.cancelado_fora_do_prazo : !c.cancelado_fora_do_prazo));
  const remarcacoes = lista.filter((c) => c.remarcado && c.novo_inicio);
  const cancelamentos = lista.filter((c) => !(c.remarcado && c.novo_inicio));
  return (
    <AdminShell ativa="pedidos">
      <div className="page-title"><div><h1>Pedidos</h1><p className="page-desc">Cancelamentos e remarcações dos pacientes (30 dias). Com justificativa, libere a remarcação.</p></div></div>
      <div className="tabs-sub">
        {[["todos", "Todos"], ["fora", "Contam como dadas"], ["no", "Dentro do prazo"]].map(([k, t]) => (
          <button key={k} className={filtro === k ? "ativo" : ""} onClick={() => setFiltro(k)}>{t}</button>
        ))}
      </div>
      <ErroBox erro={recentes.erro} onTentar={recentes.recarregar} />
      {recentes.carregando && <div className="card"><Carregando /></div>}
      {recentes.dados && (
        <div className="pedidos-tabelas">
          <TabelaPedidos titulo="Cancelamentos" lista={cancelamentos} vazio="Nenhum cancelamento neste filtro." onLiberar={setLiberar} />
          <TabelaPedidos titulo="Remarcações" lista={remarcacoes} vazio="Nenhuma remarcação neste filtro." remarcacao />
        </div>
      )}
      <ModalAcao open={!!liberar} onClose={(r, ok) => { setLiberar(null); if (ok) recentes.recarregar(); }}
        title="Liberar remarcação" textoBotao="Liberar sem cobrança" subtitle={liberar ? `${liberar.nome_completo} · ${fmtQuando(liberar.inicio)}` : ""}
        acao={() => POST(`/agendamentos/${liberar.id}/liberar-remarcacao`)} sucesso="Remarcação liberada. O paciente já pode escolher outro horário.">
        <p style={{ fontSize: 14 }}>Use quando houver uma justificativa. O paciente remarca sem pagar, em até 30 dias da data original. A remarcação não poderá ser remarcada de novo.</p>
      </ModalAcao>
    </AdminShell>
  );
}
