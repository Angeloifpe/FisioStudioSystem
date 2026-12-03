import { useState } from "react";
import { SeletorDia } from "../../componentes/agendamento";
import { Button, Carregando, Chip, ErroBox, ModChip, Vazio, PagamentoChip } from "../../componentes/basicos";
import { ir } from "../../componentes/contexto";
import { useCarregar } from "../../hooks/useCarregar";
import { AdminShell } from "./AdminShell";

import { AgendarPeloAdminModal } from "./modais/agendamento";
import { ChipEvolucao, useAcoesAtendimento } from "./AcoesAtendimento";
import { GET, qs } from "../../servicos/api";
import { PARA, nomeAvaliacao } from "../../utils/constantes";
import { chaveDia, deChave, ehHoje, fmtDiaLongo, fmtHora } from "../../utils/datas";

export function AdminAtendimentosPage({ query }) {
  const dia = query.data || chaveDia(new Date());
  const lista = useCarregar(() => GET(`/agendamentos${qs({ data: dia })}`), [dia]);
  const [modal, setModal] = useState(null); // {tipo, a}
  const [ocultarCancelados, setOcultarCancelados] = useState(true);
  const mudarDia = (d) => ir(`#/admin/atendimentos?data=${chaveDia(d)}`);
  const fechar = (r, ok) => { setModal(null); if (ok) lista.recarregar(); };
  const itens = (lista.dados || []).filter((a) => !ocultarCancelados || a.status !== "CANCELADO");
  // Agrupa por horário de início (a lista já vem em ordem de horário)
  const grupos = [];
  for (const a of itens) {
    const hora = fmtHora(a.inicio);
    let g = grupos[grupos.length - 1];
    if (!g || g.hora !== hora) { g = { hora, ate: fmtHora(a.fim), fim: new Date(a.fim), itens: [] }; grupos.push(g); }
    if (new Date(a.fim) > g.fim) { g.fim = new Date(a.fim); g.ate = fmtHora(a.fim); }
    g.itens.push(a);
  }

  const { acoes, modal: modalEvolucao } = useAcoesAtendimento(lista.recarregar);

  // Cor alternada linha a linha, contínua entre os horários
  const ordem = new Map(grupos.flatMap((g) => g.itens).map((a, i) => [a.id, i]));

  return (
    <AdminShell ativa="atendimentos">
      <div className="page-title">
        <div><h1>Atendimentos</h1><p className="page-desc">Atendimentos do dia: presença, falta, evolução, agendar, remarcar e cancelar.</p><p>{fmtDiaLongo(deChave(dia))}{ehHoje(deChave(dia)) ? " · hoje" : ""}</p></div>
        <div className="actions">
          <Button size="sm" onClick={() => setModal({ tipo: "agendar" })}>Agendar paciente manualmente</Button>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <SeletorDia dia={dia} onMudar={mudarDia} />
        <label className="checkbox-row" style={{ alignItems: "center" }}><input type="checkbox" checked={ocultarCancelados} onChange={(e) => setOcultarCancelados(e.target.checked)} /><span>Ocultar cancelados</span></label>
      </div>
      <div className="card atend-card">
        <ErroBox erro={lista.erro} onTentar={lista.recarregar} />
        {lista.carregando && <Carregando />}
        {lista.dados && itens.length === 0 && <Vazio>Nenhum atendimento neste dia.</Vazio>}
        {grupos.length > 0 && (
          <div className="atend-tabela">
            <div className="atend-cab" aria-hidden="true"><span>Horário</span><span>Paciente</span><span>Atendimento</span><span>Situação</span><span>Ações</span></div>
            {grupos.map((g) => (
              <div key={g.hora} className="hora-grupo atend-grupo">
                <div className="hora-rotulo">{g.hora}<span className="muted">até {g.ate}</span></div>
                <div className="hora-pacientes">
                  {g.itens.map((a) => <LinhaAtendimento key={a.id} a={a} alternada={ordem.get(a.id) % 2 === 1} acoes={acoes} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalEvolucao}
      {modal?.tipo === "agendar" && <AgendarPeloAdminModal diaInicial={dia} onClose={fechar} />}
    </AdminShell>
  );
}

/** Uma linha da tabela. Situação: Compareceu ou Faltou (o que a clínica marcou) e a evolução. */
function LinhaAtendimento({ a, alternada, acoes }) {
  const cancelado = a.status === "CANCELADO" || a.status === "CANCELAMENTO_SOLICITADO";
  const presenca = a.status === "REALIZADO" ? <Chip color="verde">Compareceu</Chip> : a.status === "FALTA" ? <Chip color="vermelho">Faltou</Chip> : null;
  return (
    <div className={`atend-linha ${cancelado ? "cancelada" : ""} ${alternada ? "alternada" : ""}`}>
      <div className="atend-paciente">
        <a href={`#/admin/pacientes/${a.paciente_id}`} className="hora-nome">{a.nome_completo}</a>
        {cancelado && <span className="muted" style={{ fontSize: 12 }}>Cancelado{a.motivo_cancelamento ? `: ${a.motivo_cancelamento}` : ""}</span>}
      </div>
      <div className="hora-tipo">
        {a.avaliacao_para ? <Chip color="amarelo">{nomeAvaliacao(a.avaliacao_para)}</Chip> : <ModChip mod={a.modalidade} experimental={a.experimental} />}<PagamentoChip a={a} />
        {a.reposicao_de && <Chip color="roxo">Remarcação</Chip>}
        {a.fixo_id && <Chip color="roxo">Fixo</Chip>}
      </div>
      <div className="hora-status">{presenca}<ChipEvolucao a={a} />{!presenca && !a.registro_id && <span className="muted">—</span>}</div>
      {acoes(a)}
    </div>
  );
}
