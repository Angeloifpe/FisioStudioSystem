import { useState, useMemo } from "react";
import { Icon } from "../../componentes/Icon";
import { Modal, ModalAcoes } from "../../componentes/Modal";
import { Button, ErroBox } from "../../componentes/basicos";
import { useApp } from "../../componentes/contexto";
import { POST } from "../../servicos/api";
import { VALOR_AVALIACAO_FISIO, VALOR_EXPERIMENTAL, WHATSAPP_EXIBICAO, WHATSAPP_NOME, fmtReais, linkWhatsApp } from "../../utils/constantes";

/** Aviso mostrado ao marcar, pagar e cancelar: cita só o atendimento em questão. */
export function avisoSemDevolucao(experimental) {
  return experimental
    ? "A aula experimental de pilates não tem devolução: se for cancelada, o valor pago não é estornado."
    : "A avaliação de fisioterapia não tem devolução: se for cancelada, o valor pago não é estornado.";
}

/** Card levemente vermelho com o aviso de não devolução. */
export function AvisoSemDevolucao({ experimental, style }) {
  return <div className="aviso-vermelho aviso-sem-devolucao" style={style}><Icon.Alert /> <span>{avisoSemDevolucao(experimental)}</span></div>;
}

/** Primeiro atendimento pago antes: aula experimental de pilates e avaliação de fisioterapia. */
export const ehPrimeiroAtendimento = (a) => !!a && (a.experimental || a.modalidade === "AVALIACAO");

// ---------- Pagamento (simulação): na clínica (dinheiro/cartão) ou Pix com chave e QR code fictícios ----------
/**
 * pagamento: { id?, nome, quando, onConfirmar?(forma) }. Sem onConfirmar, grava a forma no agendamento
 * já existente (pagamento.id). Com onConfirmar, quem chama grava o agendamento junto com a forma.
 * forma: "PIX" (já fica pago) ou "NA_CLINICA" (fica "Aguardando pagamento" até a clínica registrar).
 */
export function PagamentoModal({ pagamento, onClose }) {
  const [forma, setForma] = useState(null); // CLINICA | PIX
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const { me } = useApp();
  const aberto = !!pagamento;
  const valor = pagamento?.experimental ? VALOR_EXPERIMENTAL : VALOR_AVALIACAO_FISIO;
  const msgWhats = pagamento ? `Olá! Sou ${me?.nome_completo || "paciente"} e paguei por Pix a ${pagamento.nome.toLowerCase()} de ${pagamento.quando} (${fmtReais(valor)}). Segue o comprovante.` : "";
  const chave = useMemo(() => (pagamento ? chavePixSimulada(pagamento.id || pagamento.quando) : ""), [pagamento]);

  function fechar(resultado) { setForma(null); setCopiado(false); setErro(null); onClose(resultado || null); }
  async function concluir() {
    setEnviando(true); setErro(null);
    const formaApi = forma === "PIX" ? "PIX" : "NA_CLINICA";
    try {
      const r = pagamento.onConfirmar
        ? await pagamento.onConfirmar(formaApi)
        : await POST(`/agendamentos/${pagamento.id}/forma-pagamento`, { forma: formaApi });
      fechar({ forma: formaApi, agendamento: r });
    } catch (x) { setErro(x); } finally { setEnviando(false); }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(chave); setCopiado(true); } catch { setCopiado(false); }
  }

  return (
    <Modal open={aberto} onClose={() => fechar(false)} title="Pagamento" subtitle={pagamento ? `${pagamento.nome} · ${pagamento.quando}` : ""}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="pagamento-valor"><span>Valor da {pagamento?.experimental ? "aula experimental de pilates" : "avaliação de fisioterapia"}</span><strong>{fmtReais(valor)}</strong></div>
        <div className="pagamento-opcoes">
          {[["PIX", "Pix", "Pague com o QR code ou a chave copia e cola e envie o comprovante pelo WhatsApp."], ["CLINICA", "Dinheiro ou cartão", "Pague na recepção da clínica."]].map(([k, t, d]) => (
            <label key={k} className={`radio-card ${forma === k ? "selected" : ""}`}>
              <input type="radio" style={{ display: "none" }} checked={forma === k} onChange={() => setForma(k)} />
              <span className="radio-dot">{forma === k && <span className="inner" />}</span>
              <span>{t}<br /><small className="muted">{d}</small></span>
            </label>
          ))}
        </div>

        {forma === "CLINICA" && <div className="aviso-box"><span>Vá até a clínica e pague em dinheiro ou cartão. Quando a clínica registrar o pagamento, seu agendamento será confirmado.</span></div>}

        {forma === "PIX" && (
          <div className="pix-box">
            <QrCodeSimulado texto={chave} />
            <div className="pix-dados">
              <p className="eyebrow">PIX COPIA E COLA</p>
              <code className="pix-chave">{chave}</code>
              <Button size="sm" variant="outline" onClick={copiar}>{copiado ? "Copiado!" : "Copiar chave Pix"}</Button>
              <p className="muted" style={{ fontSize: 12 }}>Simulação para demonstração: nenhum valor é cobrado.</p>
            </div>
            <div className="pix-instrucao">
              <p><strong>Depois de pagar, envie o comprovante do Pix pelo WhatsApp para {WHATSAPP_NOME} ({WHATSAPP_EXIBICAO}).</strong> Seu horário fica como <strong>Aguardando confirmação</strong> até a clínica conferir o pagamento; aí ele passa a <strong>Confirmado</strong>.</p>
              <a className="btn btn-outline btn-sm" href={linkWhatsApp(msgWhats)} target="_blank" rel="noopener noreferrer">Enviar comprovante para {WHATSAPP_NOME}</a>
            </div>
          </div>
        )}

        <AvisoSemDevolucao experimental={pagamento?.experimental} />
        <ErroBox erro={erro} />
        <ModalAcoes>
          <Button type="button" variant="outline" onClick={() => fechar(null)}>Voltar</Button>
          <Button type="button" disabled={!forma} carregando={enviando} onClick={concluir}>Pronto</Button>
        </ModalAcoes>
      </div>
    </Modal>
  );
}

/** Chave Pix "copia e cola" no formato do Pix, mas fictícia (só para demonstração). */
function chavePixSimulada(base) {
  const txid = String(base).replace(/[^a-zA-Z0-9]/g, "").slice(0, 25).toUpperCase() || "FISIOSTUDIO";
  const conta = "0014br.gov.bcb.pix0136fisiostudio-simulacao@pix.exemplo";
  const corpo = `000201010212${"26" + String(conta.length).padStart(2, "0") + conta}52040000530398654040.005802BR5911FISIOSTUDIO6006RECIFE62${String(txid.length + 4).padStart(2, "0")}05${String(txid.length).padStart(2, "0")}${txid}6304`;
  return corpo + crc16(corpo);
}

function crc16(s) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Desenho com cara de QR code, gerado a partir do texto (não é lido por câmera: é só simulação). */
function QrCodeSimulado({ texto }) {
  const n = 29;
  const celulas = useMemo(() => {
    let h = 2166136261;
    const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; };
    for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
    const finder = (x, y) => {
      for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
        const dx = x - ox, dy = y - oy;
        if (dx >= -1 && dx <= 7 && dy >= -1 && dy <= 7) {
          if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return 0;
          const borda = dx === 0 || dy === 0 || dx === 6 || dy === 6;
          const miolo = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          return borda || miolo ? 1 : 0;
        }
      }
      return null;
    };
    const lista = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const f = finder(x, y);
      if (f === 1 || (f === null && rnd() > 0.52)) lista.push([x, y]);
    }
    return lista;
  }, [texto]);
  return (
    <svg className="pix-qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="QR code Pix (simulação)">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
      {celulas.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="#2b1a26" />)}
    </svg>
  );
}
