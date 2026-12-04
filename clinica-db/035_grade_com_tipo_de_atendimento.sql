-- =============================================================================
-- 035 - Grade com o tipo de atendimento de cada horário
--
-- A grade semanal (tabela pilates_grade) passa a ter, em cada horário, o tipo
-- de atendimento: pilates, avaliação ou fisioterapia. A turma de pilates diz
-- também se recebe aula experimental (aceita_experimental): "aula experimental"
-- é uma turma de pilates normal que também recebe alunos em aula experimental.
--
-- A agenda passa a ser aberta sozinha: fn_manter_agenda_aberta() abre os
-- horários da grade dos próximos 60 dias (todos os tipos), pulando feriados e o
-- que não cabe. A API chama a função ao listar horários (no máximo uma vez a
-- cada poucos minutos); config_clinica.agenda_aberta_ate guarda até onde abriu.
-- =============================================================================

BEGIN;

ALTER TABLE pilates_grade
  ADD COLUMN tipo modalidade NOT NULL DEFAULT 'PILATES',
  ADD COLUMN aceita_experimental BOOLEAN NOT NULL DEFAULT TRUE;
COMMENT ON COLUMN pilates_grade.tipo IS 'Tipo de atendimento do horário: PILATES, AVALIACAO ou FISIOTERAPIA.';
COMMENT ON COLUMN pilates_grade.aceita_experimental IS 'Turma de pilates que também recebe alunos em aula experimental.';

ALTER TABLE config_clinica ADD COLUMN agenda_aberta_ate DATE;

-- 1. O horário respeita a grade? -------------------------------------------------------
-- Pilates: é uma turma de pilates da grade. Avaliação e fisioterapia: são exatamente
-- um horário do mesmo tipo na grade, ou não batem com nenhum outro horário da grade.
CREATE OR REPLACE FUNCTION fn_respeita_grade_pilates(p_modalidade modalidade, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ)
RETURNS BOOLEAN AS $$
  SELECT CASE
    WHEN p_modalidade = 'PILATES' THEN EXISTS (
      SELECT 1 FROM pilates_grade g
       WHERE g.tipo = 'PILATES'
         AND g.dia_semana = fn_dia_semana(p_inicio)
         AND g.inicio = fn_hora_local(p_inicio)
         AND g.fim    = fn_hora_local(p_fim))
    ELSE NOT EXISTS (
      SELECT 1 FROM pilates_grade g
       WHERE g.dia_semana = fn_dia_semana(p_inicio)
         AND g.inicio < fn_hora_local(p_fim)
         AND g.fim    > fn_hora_local(p_inicio)
         AND NOT (g.tipo = p_modalidade AND g.inicio = fn_hora_local(p_inicio) AND g.fim = fn_hora_local(p_fim)))
  END;
$$ LANGUAGE sql STABLE;

-- Mensagem de conflito com o tipo do horário da grade (a de 034 falava só de pilates)
CREATE OR REPLACE FUNCTION fn_horario_na_grade() RETURNS TRIGGER AS $$
DECLARE
  v_dia  SMALLINT := fn_dia_semana(NEW.inicio);
  v_aula pilates_grade%ROWTYPE;
BEGIN
  IF fn_excecao_da_clinica(NEW.excecao_funcionamento) OR fn_respeita_grade_pilates(NEW.modalidade, NEW.inicio, NEW.fim) THEN
    RETURN NEW;
  END IF;
  IF NEW.modalidade = 'PILATES' THEN
    RAISE EXCEPTION 'Aula de pilates fora da grade: na % as aulas são %',
      fn_nome_dia(v_dia), COALESCE(fn_aulas_do_dia(v_dia), 'nenhuma');
  END IF;
  SELECT * INTO v_aula FROM pilates_grade g
   WHERE g.dia_semana = v_dia AND g.inicio < fn_hora_local(NEW.fim) AND g.fim > fn_hora_local(NEW.inicio)
   ORDER BY g.inicio LIMIT 1;
  RAISE EXCEPTION 'Neste horário a grade tem % (% às %)',
    CASE v_aula.tipo WHEN 'PILATES' THEN 'aula de pilates' WHEN 'AVALIACAO' THEN 'avaliação' ELSE 'fisioterapia' END,
    to_char(v_aula.inicio, 'HH24:MI'), to_char(v_aula.fim, 'HH24:MI');
END;
$$ LANGUAGE plpgsql;

-- Só as turmas de pilates entram nas mensagens de "aulas do dia"
CREATE OR REPLACE FUNCTION fn_aulas_do_dia(p_dia SMALLINT) RETURNS TEXT AS $$
  SELECT string_agg(to_char(inicio, 'HH24:MI') || '–' || to_char(fim, 'HH24:MI'), ', ' ORDER BY inicio)
    FROM pilates_grade WHERE dia_semana = p_dia AND tipo = 'PILATES';
$$ LANGUAGE sql STABLE;

-- 2. Aula experimental só nas turmas que a recebem ---------------------------------------
CREATE OR REPLACE FUNCTION fn_turma_aceita_experimental(p_horario_id UUID) RETURNS BOOLEAN AS $$
  SELECT COALESCE((
    SELECT g.aceita_experimental
      FROM horarios h
      JOIN pilates_grade g ON g.tipo = 'PILATES' AND g.dia_semana = fn_dia_semana(h.inicio) AND g.inicio = fn_hora_local(h.inicio)
     WHERE h.id = p_horario_id
  ), TRUE);
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION fn_valida_turma_experimental() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.experimental AND NOT fn_pela_clinica() AND NOT fn_turma_aceita_experimental(NEW.horario_id) THEN
    RAISE EXCEPTION 'Esta turma não recebe aula experimental. Escolha outro horário.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_valida_turma_experimental ON agendamentos;
CREATE TRIGGER trg_valida_turma_experimental
  BEFORE INSERT ON agendamentos
  FOR EACH ROW EXECUTE FUNCTION fn_valida_turma_experimental();

-- 3. Abrir a grade: cada horário com o seu tipo ------------------------------------------
CREATE OR REPLACE FUNCTION fn_abrir_aulas_pilates(p_de DATE, p_ate DATE) RETURNS INTEGER AS $$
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
    SELECT g.tipo,
           (d::date + g.inicio) AT TIME ZONE 'America/Sao_Paulo' AS inicio,
           (d::date + g.fim)    AT TIME ZONE 'America/Sao_Paulo' AS fim
      FROM generate_series(p_de, p_ate, INTERVAL '1 day') d
      JOIN pilates_grade g ON g.dia_semana = extract(isodow FROM d)
     WHERE NOT EXISTS (SELECT 1 FROM feriados f WHERE f.data = d::date)
     ORDER BY 2
  LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM horarios h
       WHERE NOT h.cancelado AND tstzrange(h.inicio, h.fim) && tstzrange(v_aula.inicio, v_aula.fim));
    BEGIN
      INSERT INTO horarios (modalidade, inicio, fim) VALUES (v_aula.tipo, v_aula.inicio, v_aula.fim);
      v_abertas := v_abertas + 1;
    EXCEPTION WHEN raise_exception OR exclusion_violation THEN
      NULL; -- fora do funcionamento, sobreposto...: pula
    END;
  END LOOP;
  RETURN v_abertas;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_abrir_aulas_pilates_horario(p_dia_semana SMALLINT, p_inicio TIME, p_de DATE, p_ate DATE)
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
    SELECT g.tipo,
           (d::date + g.inicio) AT TIME ZONE 'America/Sao_Paulo' AS inicio,
           (d::date + g.fim)    AT TIME ZONE 'America/Sao_Paulo' AS fim
      FROM generate_series(p_de, p_ate, INTERVAL '1 day') d
      JOIN pilates_grade g ON g.dia_semana = extract(isodow FROM d)
     WHERE g.dia_semana = p_dia_semana AND g.inicio = p_inicio
       AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.data = d::date)
     ORDER BY 2
  LOOP
    CONTINUE WHEN v_aula.inicio <= now();
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM horarios h
       WHERE NOT h.cancelado AND tstzrange(h.inicio, h.fim) && tstzrange(v_aula.inicio, v_aula.fim));
    BEGIN
      INSERT INTO horarios (modalidade, inicio, fim) VALUES (v_aula.tipo, v_aula.inicio, v_aula.fim);
      v_abertas := v_abertas + 1;
    EXCEPTION WHEN raise_exception OR exclusion_violation THEN
      NULL;
    END;
  END LOOP;
  RETURN v_abertas;
END;
$$ LANGUAGE plpgsql;

-- 4. Agenda sempre aberta para os próximos 60 dias ----------------------------------------
CREATE OR REPLACE FUNCTION fn_manter_agenda_aberta(p_dias INTEGER DEFAULT 60) RETURNS INTEGER AS $$
DECLARE
  v_ate   DATE := current_date + p_dias;
  v_desde DATE;
  v_n     INTEGER;
BEGIN
  SELECT agenda_aberta_ate INTO v_desde FROM config_clinica FOR UPDATE;
  IF v_desde IS NOT NULL AND v_desde >= v_ate THEN
    RETURN 0;
  END IF;
  -- Da primeira vez, abre a partir de hoje; depois, só os dias novos
  v_desde := GREATEST(current_date, COALESCE(v_desde + 1, current_date));
  v_n := fn_abrir_aulas_pilates(v_desde, v_ate);
  UPDATE config_clinica SET agenda_aberta_ate = v_ate;
  RETURN v_n;
END;
$$ LANGUAGE plpgsql;

-- 5. Só as turmas de pilates recebem aluno fixo -------------------------------------------
CREATE OR REPLACE FUNCTION fn_valida_fixo_em_turma_de_pilates() RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM pilates_grade WHERE dia_semana = NEW.dia_semana AND inicio = NEW.hora AND tipo <> 'PILATES') THEN
    RAISE EXCEPTION 'Este horário da grade não é uma turma de pilates';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fixo_em_turma_de_pilates ON pilates_fixos;
CREATE TRIGGER trg_fixo_em_turma_de_pilates
  BEFORE INSERT ON pilates_fixos
  FOR EACH ROW EXECUTE FUNCTION fn_valida_fixo_em_turma_de_pilates();

COMMIT;
