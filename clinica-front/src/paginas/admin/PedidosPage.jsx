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
      {lista.length === 0 ? <Vazio>{vazio}</Vazio> : (
        <div className="table-wrap pedidos-rolagem">
        <table className="table">
          <thead>
            <tr>
              <th>Paciente</th><th>Atendimento</th><th>{remarcacao ? "Horário antigo" : "Horário cancelado"}</th>
              {remarcacao && <th>Novo horário</th>}<th>Prazo</th><th>Motivo</th><th>Quando</th>{!remarcacao && <th></th>}
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id}>
                <td data-label="Paciente" style={{ fontWeight: 600 }}>{c.nome_completo}</td>
                <td data-label="Atendimento"><Atendimento c={c} /></td>
                <td data-label={remarcacao ? "Horário antigo" : "Horário cancelado"}>{fmtQuando(c.inicio)}</td>
                {remarcacao && <td data-label="Novo horário"><Chip color="roxo">{fmtQuando(c.novo_inicio)}</Chip></td>}
                <td data-label="Prazo"><ChipPrazo a={c} /></td>
                <td data-label="Motivo">{c.motivo_cancelamento || "—"}</td>
                <td data-label="Quando">{fmtRelativo(c.cancelamento_solicitado_em)}</td>
                {!remarcacao && <td data-label="">{podeLiberar(c) && <Button size="sm" variant="outline" onClick={() => onLiberar(c)}>Liberar remarcação</Button>}</td>}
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
      <div className="page-title"><div><h1>Pedidos</h1><p>Cancelamentos e remarcações feitos pelos pacientes nos últimos 30 dias. Pilates com menos de 2 horas conta como aula dada; fisioterapia conta sempre como sessão feita. Se houver justificativa, libere a remarcação.</p></div></div>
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
