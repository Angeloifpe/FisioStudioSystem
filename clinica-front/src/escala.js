// ===========================================================================
// Escala da interface para telas grandes (monitor Full HD, projetor, TV 4K)
//
// O layout foi desenhado para ~1440×820. Em telas maiores, tudo cresce na mesma
// proporção (CSS zoom no <html>), em vez de ficar pequeno no meio da tela.
// Celular, tablet, notebook e projetor comum (1024×768, 1280×800) ficam em 1×.
//
// Também liga as classes de "tela baixa" (alt-1000 e alt-800), usadas no lugar
// de @media (max-height): com zoom, o que importa é a altura que sobra para o
// layout (altura da janela ÷ zoom), não a altura da janela.
//
// Cada navegador trata vh/dvh dentro de zoom de um jeito; o fator real é medido
// e vai para --zf, que o CSS usa em --tela-h e --tela-w (veja estilos/escala.css).
// ===========================================================================
const BASE_L = 1440;
const BASE_A = 820;
const ZOOM_MAX = 2.6;

const raiz = document.documentElement;
let ultimo = "";

function calcularZoom(l, a) {
  const z = Math.min(l / BASE_L, a / BASE_A);
  if (z < 1.08) return 1;
  return Math.min(ZOOM_MAX, Math.floor(z * 20) / 20);
}

function medirFatorAltura() {
  const sonda = document.createElement("div");
  sonda.style.cssText = "position:absolute;top:0;left:-9999px;width:1px;height:100vh;visibility:hidden;pointer-events:none";
  document.body.appendChild(sonda);
  const fator = sonda.getBoundingClientRect().height / window.innerHeight;
  sonda.remove();
  return fator > 0.5 ? Math.round(fator * 1000) / 1000 : 1;
}

function aplicar() {
  const l = window.innerWidth;
  const a = window.innerHeight;
  const z = calcularZoom(l, a);
  const chave = `${l}x${a}`;
  if (chave === ultimo) return;
  ultimo = chave;

  raiz.style.zoom = z === 1 ? "" : String(z);
  const fator = z === 1 ? 1 : medirFatorAltura();
  raiz.style.setProperty("--zf", String(fator));

  // Altura útil para o layout, em px de CSS (descontado o zoom)
  const alturaUtil = a / z;
  raiz.classList.toggle("alt-1000", l > 900 && alturaUtil <= 1000);
  raiz.classList.toggle("alt-800", alturaUtil <= 800);
  raiz.dataset.zoom = String(z);
}

function iniciar() {
  aplicar();
  window.addEventListener("resize", aplicar);
  window.addEventListener("orientationchange", aplicar);
}

if (document.body) iniciar();
else document.addEventListener("DOMContentLoaded", iniciar);
