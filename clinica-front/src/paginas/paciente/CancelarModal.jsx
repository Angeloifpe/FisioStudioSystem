import { useState } from "react";
import { Icon } from "../../componentes/Icon";
import { Modal, ModalAcoes } from "../../componentes/Modal";
import { Button, ErroBox, Field } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { useEnviar } from "./EscolherHorario";
import { avisoSemDevolucao, ehPrimeiroAtendimento } from "./PagamentoModal";
import { cap, descAtendimento, nomeAtendimento, textoPrazo } from "./regras";
import { SeletorRemarcacao, marcarNovoDepoisDeCancelar } from "./remarcacao";
import { POST } from "../../servicos/api";
import { addDias, fmtDiaCurto, fmtQuando } from "../../utils/datas";

export function CancelarModal({ a, open, onClose, antecedencia, remarcar = false }) {
  const { toast } = useApp();
  const [etapa, setEtapa] = useState("confirmar"); // confirmar | cancelado
  const [motivo, setMotivo] = useState("");
  const [res, setRes] = useState(null);
  const env = useEnviar();
  const nome = nomeAtendimento(a);
  const pilatesRegular = a.modalidade === "PILATES" && !a.experimental;
  const fisio = a.modalidade === "FISIOTERAPIA";
  const reposicao = pilatesRegular && !!a.reposicao_de;
  const limite = addDias(new Date(a.inicio), 30); // a remarcação vale por 30 dias
  const minutosAte = (new Date(a.inicio) - new Date()) / 60000;
  const noPrazo = minutosAte >= antecedencia;

  const fechar = (mudou) => onClose(!!mudou);
  async function cancelar() {
    const r = await env.enviar(() => POST(`/agendamentos/${a.id}/solicitar-cancelamento`, { motivo: motivo.trim() || undefined }));
    if (r) { setRes(r); setEtapa("cancelado"); }
  }
  async function marcarNovo(x) {
    const r = await env.enviar(() => marcarNovoDepoisDeCancelar(a, x));
    if (r) { toast(`${cap(nome)} remarcada para ${fmtQuando(r.inicio)}.`); fechar(true); }
  }

  const titulo = etapa === "cancelado" ? `${cap(nome)} cancelada` : remarcar ? `Remarcar ${nome}` : `Cancelar ${nome}`;
  const podeRemarcarNova = pilatesRegular && res?.remarcacao_liberada;

  return (
    <Modal open={open} onClose={() => fechar(etapa === "cancelado")} title={titulo} subtitle={descAtendimento(a)} wide>
      {etapa === "confirmar" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {ehPrimeiroAtendimento(a) && <div className="aviso-vermelho"><Icon.Alert /> <span><strong>{avisoSemDevolucao(a.experimental)}</strong></span></div>}
          {ehPrimeiroAtendimento(a) ? null : fisio
            ? <div className="aviso-vermelho"><Icon.Alert /> <span><strong>A sessão conta como feita e não há devolução nem desconto.</strong> Para vir em outro horário, marque uma nova sessão, que é paga. Se tiver uma justificativa, fale com a clínica.</span></div>
            : reposicao
              ? <div className="aviso-vermelho"><Icon.Alert /> <span><strong>Esta aula já é uma remarcação e não pode ser remarcada.</strong> Se cancelar, ela conta como aula dada, sem desconto na mensalidade.</span></div>
              : noPrazo
                ? <div className="ok-box">Você está avisando com {textoPrazo(antecedencia)} ou mais de antecedência: a vaga fica livre e você ganha uma remarcação, válida até {fmtDiaCurto(limite)}. Não há desconto na mensalidade.</div>
                : <div className="aviso-vermelho"><Icon.Alert /> <span><strong>Faltam menos de {textoPrazo(antecedencia)}: a aula conta como dada e não pode ser remarcada.</strong> Não há desconto na mensalidade.</span></div>}
          <Field label="Motivo" optional="opcional">
            <textarea maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: consulta médica no mesmo horário" />
          </Field>
          <ErroBox erro={env.erro} />
          <ModalAcoes>
            <Button type="button" variant="outline" onClick={() => fechar(false)}>Voltar</Button>
            <Button type="button" variant={noPrazo && !fisio && !reposicao && !ehPrimeiroAtendimento(a) ? "primary" : "danger-outline"} carregando={env.enviando} onClick={cancelar}>
              {noPrazo && !reposicao ? (remarcar ? `Cancelar e escolher novo horário` : `Cancelar ${nome}`) : `Confirmar cancelamento`}
            </Button>
          </ModalAcoes>
        </div>
      )}

      {etapa === "cancelado" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {podeRemarcarNova
            ? <>
                <div className="ok-box"><strong>{cap(nome)} cancelada.</strong> Você ganhou uma remarcação, válida até {fmtDiaCurto(limite)}.</div>
                <p style={{ fontWeight: 600 }}>Quer remarcar a {nome}?</p>
                <SeletorRemarcacao a={a} ate={limite} onEscolher={marcarNovo} enviando={env.enviando} erro={env.erro} textoBotao={`Remarcar ${nome}`} />
              </>
            : <div className="aviso-vermelho"><Icon.Alert /> <span><strong>{cap(nome)} cancelada.</strong> {ehPrimeiroAtendimento(a) ? "O valor pago não é estornado." : fisio ? "A sessão conta como feita. Uma nova sessão é paga." : "A aula conta como dada e não pode ser remarcada."}</span></div>}
          <ModalAcoes><Button type="button" variant="outline" onClick={() => fechar(true)}>{podeRemarcarNova ? "Remarcar depois" : "Fechar"}</Button></ModalAcoes>
        </div>
      )}
    </Modal>
  );
}

/** Remarcar sem cancelar antes (fisioterapia, avaliação, experimental): troca de uma vez. */
