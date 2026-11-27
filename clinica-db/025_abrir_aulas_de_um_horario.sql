-- =============================================================================
-- 025 — Abrir as aulas de UM horário da grade (dia da semana + início)
--
-- Usado quando a clínica adiciona um horário na grade (modal "Funcionamento e
-- grade"): só esse horário ganha aulas na agenda. fn_abrir_aulas_pilates (010)
-- continua abrindo a grade inteira.
-- Mesmas regras: pula feriados, o que já existe e o que fica fora do
-- funcionamento ou se sobrepõe a outro horário. Alunos fixos desse horário
-- entram sozinhos nas aulas novas (gatilho do 006).
-- =============================================================================
BEGIN;

CREATE FUNCTION fn_abrir_aulas_pilates_horario(p_dia_semana SMALLINT, p_inicio TIME, p_de DATE, p_ate DATE)
RETURNS INTEGER AS $$
DECLARE
  v_aula    RECORD;
  v_abertas INTEGER := 0;
BEGIN
  IF p_ate < p_de THEN
    RAISE EXCEPTION 'A data final precisa ser depois da inicial';
  END IF;
  IF p_ate - p_de > 120 THEN
    RAISE EXCEPTION 'Abra no máximo 120 dias de cada vez';
  END IF;

  FOR v_aula IN
    SELECT (d::date + g.inicio) AT TIME ZONE 'America/Sao_Paulo' AS inicio,
           (d::date + g.fim)    AT TIME ZONE 'America/Sao_Paulo' AS fim
      FROM generate_series(p_de, p_ate, INTERVAL '1 day') d
      JOIN pilates_grade g ON g.dia_semana = extract(isodow FROM d)
     WHERE g.dia_semana = p_dia_semana AND g.inicio = p_inicio
       AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.data = d::date)
     ORDER BY 1
  LOOP
    CONTINUE WHEN v_aula.inicio <= now();
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM horarios h
       WHERE NOT h.cancelado AND tstzrange(h.inicio, h.fim) && tstzrange(v_aula.inicio, v_aula.fim));
    BEGIN
      INSERT INTO horarios (modalidade, inicio, fim) VALUES ('PILATES', v_aula.inicio, v_aula.fim);
      v_abertas := v_abertas + 1;
    EXCEPTION WHEN raise_exception OR exclusion_violation THEN
      NULL; -- fora do funcionamento, sobreposto...: pula
    END;
  END LOOP;
  RETURN v_abertas;
END;
$$ LANGUAGE plpgsql;

COMMIT;
