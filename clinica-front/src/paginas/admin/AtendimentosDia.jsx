import { useState } from "react";
import { SeletorDia } from "../../componentes/agendamento";
import { Button, Carregando, Chip, ErroBox, ModChip, Vazio } from "../../componentes/basicos";
import { useCarregar } from "../../hooks/useCarregar";
import { AgendarPeloAdminModal } from "./modais/agendamento";
import { StatusAtendimento, useAcoesAtendimento } from "./AcoesAtendimento";
import { GET, qs } from "../../servicos/api";
import { nomeAvaliacao } from "../../utils/constantes";
import { fmtHora } from "../../utils/datas";

/**
 * Atendimentos de um dia (no Painel): trocar o dia, ocultar cancelados, agendar
 * manualmente e, em cada linha, presença, evolução e ações.
 * onMudou: avisa o Painel para atualizar os cards.
 */
export function AtendimentosDia({ dia, onMudarDia, onMudou }) {
  const lista = useCarregar(() => GET(`/agendamentos${qs({ data: dia })}`), [dia]);
  const [agendar, setAgendar] = useState(false);
  const [ocultarCancelados, setOcultarCancelados] = useState(true);
  const recarregar = () => { lista.recarregar(); onMudou && onMudou(); };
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

  const { acoes, evolucaoCol, modal: modalEvolucao } = useAcoesAtendimento(recarregar);

  // Cor alternada linha a linha, contínua entre os horários
  const ordem = new Map(grupos.flatMap((g) => g.itens).map((a, i) => [a.id, i]));

  return (
    <>
      <div className="painel-barra">
        <SeletorDia dia={dia} onMudar={onMudarDia} />
        <label className="checkbox-row painel-ocultar"><input type="checkbox" checked={ocultarCancelados} onChange={(e) => setOcultarCancelados(e.target.checked)} /><span>Ocultar cancelados</span></label>
        <span className="painel-agendar"><Button size="sm" onClick={() => setAgendar(true)}>Agendar paciente manualmente</Button></span>
      </div>
      <div className="card atend-card painel-tabela">
        <ErroBox erro={lista.erro} onTentar={lista.recarregar} />
        {lista.carregando && !lista.dados && <Carregando />}
        {lista.dados && itens.length === 0 && <Vazio>Nenhum atendimento neste dia.</Vazio>}
        {grupos.length > 0 && (
          <div className="atend-tabela">
            <div className="atend-cab" aria-hidden="true"><span>Horário</span><span>Paciente</span><span>Atendimento</span><span>Status</span><span>Evolução</span><span>Ações</span></div>
            {grupos.map((g) => (
              <div key={g.hora} className="hora-grupo atend-grupo">
                <div className="hora-rotulo">{g.hora}<span className="muted">até {g.ate}</span></div>
                <div className="hora-pacientes">
                  {g.itens.map((a) => <LinhaAtendimento key={a.id} a={a} alternada={ordem.get(a.id) % 2 === 1} acoes={acoes} evolucaoCol={evolucaoCol} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {modalEvolucao}
      {agendar && <AgendarPeloAdminModal diaInicial={dia} onClose={(r, ok) => { setAgendar(false); if (ok) recarregar(); }} />}
    </>
  );
}

/** Uma linha da tabela. Status: Compareceu ou Faltou (o que a clínica marcou). */
function LinhaAtendimento({ a, alternada, acoes, evolucaoCol }) {
  const cancelado = a.status === "CANCELADO" || a.status === "CANCELAMENTO_SOLICITADO";
  return (
    <div className={`atend-linha ${cancelado ? "cancelada" : ""} ${alternada ? "alternada" : ""}`}>
      <div className="atend-paciente">
        <a href={`#/admin/pacientes/${a.paciente_id}`} className="hora-nome">{a.nome_completo}</a>
        {cancelado && <span className="muted" style={{ fontSize: 12 }}>Cancelado{a.motivo_cancelamento ? `: ${a.motivo_cancelamento}` : ""}</span>}
      </div>
      <div className="hora-tipo">
        {a.avaliacao_para ? <Chip color="amarelo">{nomeAvaliacao(a.avaliacao_para)}</Chip> : <ModChip mod={a.modalidade} experimental={a.experimental} />}
        {a.reposicao_de && <Chip color="roxo">Remarcação</Chip>}
        {a.fixo_id && <Chip color="roxo">Fixo</Chip>}
      </div>
      <div className="hora-status">{a.status === "REALIZADO" || a.status === "FALTA" ? <StatusAtendimento a={a} /> : <span className="muted">—</span>}</div>
      {evolucaoCol(a)}
      {acoes(a)}
    </div>
  );
}
