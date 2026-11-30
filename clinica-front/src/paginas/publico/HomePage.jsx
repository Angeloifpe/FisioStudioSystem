import { Button, Decor } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { PublicTopbar } from "./PublicTopbar";

export function HomePage() {
  const { abrirLogin } = useApp();
  return (
    <div className="hero">
      <Decor variant="hero" />
      <span className="hero-luz hero-luz-1" aria-hidden="true" />
      <span className="hero-luz hero-luz-2" aria-hidden="true" />
      <div className="container hero-topo" style={{ position: "relative", zIndex: 2 }}><PublicTopbar /></div>
      <div className="hero-content">
        <div className="hero-badge-wrap"><span className="hero-anel" aria-hidden="true" /><span className="hero-anel hero-anel-2" aria-hidden="true" /><div className="hero-badge"><img src="img/logo-creme.png?v=2" alt="Amaria Emanuelle" /></div></div>
        <h1 className="font-serif hero-titulo" aria-label="Saúde e movimento em harmonia">
          {"Saúde e movimento em harmonia".split(" ").map((p, i) => <span key={i} aria-hidden="true">{i > 0 && " "}<span className="hero-palavra" style={{ "--i": i }}>{p}</span></span>)}
        </h1>
        <p className="sub">Fisioterapia e Pilates com atendimento humanizado. Agende e acompanhe tudo por aqui.</p>
        <div className="hero-actions">
          <Button variant="cream" size="lg" onClick={() => ir("#/cadastro")}>Criar minha conta</Button>
          <Button variant="outline-light" size="lg" onClick={abrirLogin}>Já sou paciente</Button>
        </div>
      </div>
      <p className="hero-services text-center">Fisioterapia &nbsp;•&nbsp; Pilates</p>
    </div>
  );
}
