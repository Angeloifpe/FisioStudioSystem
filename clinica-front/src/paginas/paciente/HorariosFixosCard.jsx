import { Button, Carregando } from "../../componentes/basicos";
import { ir, useApp } from "../../componentes/contexto";
import { linkWhatsApp } from "../../utils/constantes";
import { DIA_SEMANA_API } from "../../utils/datas";

// ---------- Card lateral da Home: horários fixos de pilates (só a clínica muda) ----------
export function HorariosFixosCard({ fixos, carregando, flexivel }) {
  const { me } = useApp();
  const lista = fixos || [];
  const atuais = lista.map((f) => `${DIA_SEMANA_API[f.dia_semana]} às ${f.hora}`).join(", ");
  return (
    <div className="card fixos-card">
      <h3 style={{ fontSize: 22 }}>{flexivel && lista.length === 0 ? "Minhas aulas de pilates" : "Meus horários fixos de pilates"}</h3>
      {carregando && !fixos && <Carregando />}
      {fixos && lista.length === 0 && <p className="muted" style={{ fontSize: 14 }}>{flexivel ? "Seu horário é flexível: marque as aulas quando puder vir." : "A clínica ainda vai definir seus horários."}</p>}
      <div className="fixos-lista">
        {lista.map((f) => (
          <div key={f.id} className="fixo-linha">
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{DIA_SEMANA_API[f.dia_semana]}-feira às {f.hora}</strong>
              <small className="muted">{f.aulas_reservadas} aula{Number(f.aulas_reservadas) === 1 ? "" : "s"} reservada{Number(f.aulas_reservadas) === 1 ? "" : "s"}</small>
            </div>
          </div>
        ))}
      </div>
      {flexivel && <Button size="sm" onClick={() => ir("#/paciente/aula")}>Marcar aula de pilates</Button>}
      {lista.length > 0 && <>
        <p className="muted" style={{ fontSize: 13 }}>Para mudar de dia ou horário, fale com a clínica.</p>
        <a className="btn btn-outline btn-sm" target="_blank" rel="noopener noreferrer"
          href={linkWhatsApp(`Olá! Sou ${me?.nome_completo || "aluno(a)"} e gostaria de mudar meu horário fixo de pilates. Hoje: ${atuais}.`)}>Pedir mudança pelo WhatsApp</a>
      </>}
    </div>
  );
}
