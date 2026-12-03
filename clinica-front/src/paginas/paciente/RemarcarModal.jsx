import { Icon } from "../../componentes/Icon";
import { Modal } from "../../componentes/Modal";
import { useApp } from "../../componentes/contexto";
import { useEnviar } from "./EscolherHorario";
import { cap, descAtendimento, nomeAtendimento, textoPrazo } from "./regras";
import { SeletorRemarcacao, corpoRemarcar } from "./remarcacao";
import { POST } from "../../servicos/api";
import { fmtQuando } from "../../utils/datas";

export function RemarcarModal({ a, open, onClose, antecedencia }) {
  const { toast } = useApp();
  const env = useEnviar();
  const nome = nomeAtendimento(a);
  const fisio = a.modalidade === "FISIOTERAPIA";
  async function remarcar(x) {
    const r = await env.enviar(() => POST(`/agendamentos/${a.id}/remarcar-paciente`, corpoRemarcar(x)));
    if (r) {
      toast(fisio ? `Nova sessão marcada para ${fmtQuando(r.inicio)}. A anterior conta como feita.` : `${cap(nome)} remarcada para ${fmtQuando(r.inicio)}.`);
      onClose(true);
    }
  }
  return (
    <Modal open={open} onClose={() => onClose(false)} title={`Remarcar ${nome}`} subtitle={descAtendimento(a)} wide>
      <SeletorRemarcacao a={a} onEscolher={remarcar} enviando={env.enviando} erro={env.erro} textoBotao={fisio ? "Marcar nova sessão (paga)" : `Remarcar ${nome}`}
        aviso={fisio
          ? <div className="aviso-vermelho"><Icon.Alert /> <span><strong>A remarcação da fisioterapia é paga.</strong> A sessão atual conta como feita e a nova é cobrada. Se tiver uma justificativa, fale com a clínica antes.</span></div>
          : <div className="ok-box">O pagamento feito vale para o novo horário. Só é possível remarcar até {textoPrazo(antecedencia)} antes.</div>} />
    </Modal>
  );
}
