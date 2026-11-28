-- =============================================================================
-- 029 - Turmas de pilates que aceitam remarcação
--
-- Algumas turmas são mais difíceis e não comportam alunos de fora. A clínica
-- escolhe, na grade, quais turmas podem receber remarcações. O paciente só
-- remarca (ou usa uma remarcação liberada) para uma aula de turma que aceita.
-- A clínica, ao remarcar ou agendar pelo paciente, pode usar qualquer turma
-- (a API marca a transação com fisio.pela_clinica = 'on').
-- =============================================================================

ALTER TABLE pilates_grade
  ADD COLUMN aceita_remarcacao BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN pilates_grade.aceita_remarcacao IS
  'A turma pode receber alunos remarcados (remarcação/reposição feita pelo paciente).';

-- A aula (horário) pertence a uma turma da grade que aceita remarcação?
CREATE FUNCTION fn_turma_aceita_remarcacao(p_horario_id UUID) RETURNS BOOLEAN AS $$
  SELECT COALESCE((
    SELECT g.aceita_remarcacao
      FROM horarios h
      JOIN pilates_grade g ON g.dia_semana = fn_dia_semana(h.inicio) AND g.inicio = fn_hora_local(h.inicio)
     WHERE h.id = p_horario_id
  ), TRUE);
$$ LANGUAGE sql STABLE;

CREATE FUNCTION fn_valida_turma_remarcacao() RETURNS TRIGGER AS $$
DECLARE
  v_modalidade modalidade;
BEGIN
  IF COALESCE(NEW.remarcado_de, NEW.reposicao_de) IS NULL OR NEW.experimental THEN
    RETURN NEW;
  END IF;
  IF COALESCE(current_setting('fisio.pela_clinica', TRUE), '') = 'on' THEN
    RETURN NEW;
  END IF;
  SELECT modalidade INTO v_modalidade FROM horarios WHERE id = NEW.horario_id;
  IF v_modalidade = 'PILATES' AND NOT fn_turma_aceita_remarcacao(NEW.horario_id) THEN
    RAISE EXCEPTION 'Esta turma não recebe remarcações. Escolha outro horário.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_valida_turma_remarcacao
  BEFORE INSERT ON agendamentos
  FOR EACH ROW EXECUTE FUNCTION fn_valida_turma_remarcacao();
