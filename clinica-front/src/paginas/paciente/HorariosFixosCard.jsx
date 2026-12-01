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
    <div className="card fixos-card com-tabela">
      <h3 style={{ fontSize: 22 }}>{flexivel && lista.length === 0 ? "Minhas aulas de pilates" : "Meus horários fixos de pilates"}</h3>
      {carregando && !fixos && <Carregando />}
      {fixos && lista.length === 0 && <p className="muted" style={{ fontSize: 14 }}>{flexivel ? "Seu horário é flexível: marque as aulas quando puder vir." : "A clínica ainda vai definir seus horários."}</p>}
      {lista.length > 0 && <div className="pac-tabela">
        <table className="table">
          <thead><tr><th>Dia</th><th>Horário</th><th>Aulas</th></tr></thead>
          <tbody>
            {lista.map((f) => (
              <tr key={f.id}>
                <td data-label="Dia"><strong>{DIA_SEMANA_API[f.dia_semana]}</strong></td>
                <td data-label="Horário">{f.hora}</td>
                <td data-label="Aulas">{f.aulas_reservadas} reservada{Number(f.aulas_reservadas) === 1 ? "" : "s"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {flexivel && <Button size="sm" onClick={() => ir("#/paciente/aula")}>Marcar aula de pilates</Button>}
      {lista.length > 0 && <>
        <p className="muted" style={{ fontSize: 13 }}>Para mudar de dia ou horário, fale com a clínica.</p>
        <a className="btn btn-outline btn-sm" target="_blank" rel="noopener noreferrer"
          href={linkWhatsApp(`Olá! Sou ${me?.nome_completo || "aluno(a)"} e gostaria de mudar meu horário fixo de pilates. Hoje: ${atuais}.`)}>Pedir mudança pelo WhatsApp</a>
      </>}
    </div>
  );
}
