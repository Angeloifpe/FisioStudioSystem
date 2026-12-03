-- =============================================================================
-- 034 - A clínica marca em qualquer dia e horário (exceção)
--
-- A clínica pode agendar uma consulta de qualquer paciente no dia e na hora
-- que quiser, inclusive na sexta, no fim de semana, em feriado, fora do horário
-- de funcionamento ou fora da grade de pilates. É sempre uma exceção feita
-- por ela: o horário é criado só para aquele atendimento (vaga única) e some
-- da agenda se o atendimento for cancelado.
--
-- Só vale quando a API marca a transação como feita pela clínica
-- (set_config('fisio.pela_clinica', 'on', true)). O paciente continua
-- preso às regras de sempre.
--
-- Pela clínica também deixam de valer, em qualquer agendamento dela:
--   - a exigência de o paciente estar matriculado na modalidade;
--   - o limite de aulas de pilates por dia e por semana.
-- Continuam valendo: vagas, horário bloqueado, uma avaliação pendente por
-- modalidade, aula experimental só de pilates e dois atendimentos ao mesmo
-- tempo (a clínica atende uma coisa por vez).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION fn_pela_clinica() RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('fisio.pela_clinica', TRUE), '') = 'on';
$$ LANGUAGE sql STABLE;

-- Horário de exceção aberto pela clínica: qualquer dia, hora e modalidade
CREATE OR REPLACE FUNCTION fn_excecao_da_clinica(p_excecao BOOLEAN) RETURNS BOOLEAN AS $$
  SELECT COALESCE(p_excecao, FALSE) AND fn_pela_clinica();
$$ LANGUAGE sql STABLE;

-- 1. Gatilhos dos horários ------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_horario_no_funcionamento() RETURNS TRIGGER AS $$
DECLARE
  v_dia    SMALLINT := fn_dia_semana(NEW.inicio);
  v_faixas TEXT;
BEGIN
  IF fn_excecao_da_clinica(NEW.excecao_funcionamento) THEN
    RETURN NEW;
  END IF;
  -- Exceção aberta pela clínica pela tela de horários: fisioterapia na quarta-feira à tarde
  IF NEW.excecao_funcionamento THEN
    IF NEW.modalidade = 'FISIOTERAPIA' AND v_dia = 3 AND fn_hora_local(NEW.inicio) >= '12:00' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Fora do funcionamento, só é possível abrir fisioterapia na quarta-feira à tarde';
  END IF;
  IF fn_dentro_do_funcionamento(NEW.inicio, NEW.fim) THEN
    RETURN NEW;
  END IF;
  v_faixas := fn_faixas_do_dia(v_dia);
  IF v_faixas IS NULL THEN
    RAISE EXCEPTION 'A clínica não abre na %', fn_nome_dia(v_dia);
  END IF;
  RAISE EXCEPTION 'Fora do horário de funcionamento: na % a clínica atende das %', fn_nome_dia(v_dia), v_faixas;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_horario_dia_util() RETURNS TRIGGER AS $$
BEGIN
  IF fn_excecao_da_clinica(NEW.excecao_funcionamento) THEN
    RETURN NEW;
  END IF;
  IF extract(isodow FROM NEW.inicio AT TIME ZONE 'America/Sao_Paulo') IN (6, 7) THEN
    RAISE EXCEPTION 'A clínica funciona de segunda a sexta';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_horario_nao_em_feriado() RETURNS TRIGGER AS $$
DECLARE
  v_nome TEXT;
BEGIN
  IF fn_excecao_da_clinica(NEW.excecao_funcionamento) THEN
    RETURN NEW;
  END IF;
  SELECT nome INTO v_nome FROM feriados
   WHERE data = (NEW.inicio AT TIME ZONE 'America/Sao_Paulo')::date;
  IF v_nome IS NOT NULL THEN
    RAISE EXCEPTION 'A clínica não abre neste dia (feriado: %)', v_nome;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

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
  RAISE EXCEPTION 'Neste horário tem aula de pilates (% às %)',
    to_char(v_aula.inicio, 'HH24:MI'), to_char(v_aula.fim, 'HH24:MI');
END;
$$ LANGUAGE plpgsql;

-- 2. Agendamento em dia fechado: vale no horário de exceção da clínica ----------------------
CREATE OR REPLACE FUNCTION fn_agendamento_dia_aberto() RETURNS TRIGGER AS $$
DECLARE
  v_inicio TIMESTAMPTZ;
  v_exc    BOOLEAN;
  v_nome   TEXT;
BEGIN
  SELECT inicio, excecao_funcionamento INTO v_inicio, v_exc FROM horarios WHERE id = NEW.horario_id;
  IF fn_excecao_da_clinica(v_exc) THEN
    RETURN NEW;
  END IF;
  IF extract(isodow FROM v_inicio AT TIME ZONE 'America/Sao_Paulo') IN (6, 7) THEN
    RAISE EXCEPTION 'A clínica funciona de segunda a sexta';
  END IF;
  SELECT nome INTO v_nome FROM feriados WHERE data = (v_inicio AT TIME ZONE 'America/Sao_Paulo')::date;
  IF v_nome IS NOT NULL THEN
    RAISE EXCEPTION 'A clínica não abre neste dia (feriado: %)', v_nome;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Validação do agendamento (a de 024, com as exceções da clínica) ----------------------
CREATE OR REPLACE FUNCTION fn_valida_agendamento() RETURNS TRIGGER AS $$
DECLARE
  v_modalidade modalidade;
  v_capacidade SMALLINT;
  v_bloqueado  BOOLEAN;
  v_ocupadas   INTEGER;
  v_situacao   situacao_paciente;
  v_lib_pil    BOOLEAN;
  v_lib_fis    BOOLEAN;
  v_inicio     TIMESTAMPTZ;
  v_semana     INTEGER;
  v_clinica    BOOLEAN := fn_pela_clinica();
BEGIN
  -- Trava o horário para que agendamentos simultâneos não estourem as vagas
  SELECT modalidade, capacidade, bloqueado, inicio
    INTO v_modalidade, v_capacidade, v_bloqueado, v_inicio
    FROM horarios
   WHERE id = NEW.horario_id
     FOR UPDATE;

  IF v_bloqueado THEN
    RAISE EXCEPTION 'Horário bloqueado';
  END IF;

  SELECT COUNT(*) INTO v_ocupadas
    FROM agendamentos
   WHERE horario_id = NEW.horario_id AND status <> 'CANCELADO';

  IF v_ocupadas >= v_capacidade THEN
    RAISE EXCEPTION 'Horário sem vagas';
  END IF;

  -- Trava o paciente para serializar agendamentos do mesmo paciente
  SELECT situacao, liberado_pilates, liberado_fisioterapia
    INTO v_situacao, v_lib_pil, v_lib_fis
    FROM pacientes
   WHERE id = NEW.paciente_id
     FOR UPDATE;

  -- Só a avaliação diz para qual modalidade é
  IF v_modalidade = 'AVALIACAO' THEN
    NEW.avaliacao_para := COALESCE(NEW.avaliacao_para, 'AMBAS');
  ELSE
    NEW.avaliacao_para := NULL;
  END IF;

  -- Aula experimental: só em pilates e só para quem ainda não foi liberado para o pilates
  IF NEW.experimental THEN
    IF v_modalidade <> 'PILATES' THEN
      RAISE EXCEPTION 'Aula experimental só existe para pilates';
    END IF;
    IF NOT v_clinica AND (v_situacao NOT IN ('AGUARDANDO_AVALIACAO', 'LIBERADO') OR v_lib_pil) THEN
      RAISE EXCEPTION 'Aula experimental só para paciente aguardando avaliação de pilates';
    END IF;
    RETURN NEW;
  END IF;

  -- Reposição/remarcação: de um atendimento do próprio paciente, cancelado,
  -- com remarcação liberada e da mesma modalidade
  IF NEW.reposicao_de IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
        FROM agendamentos o
        JOIN horarios oh ON oh.id = o.horario_id
       WHERE o.id = NEW.reposicao_de
         AND o.paciente_id = NEW.paciente_id
         AND oh.modalidade = v_modalidade
         AND o.status = 'CANCELADO'
         AND o.reposicao_liberada
    ) THEN
      RAISE EXCEPTION 'Reposição não liberada pela cliente para este tipo de atendimento';
    END IF;
  END IF;

  IF v_modalidade = 'AVALIACAO' THEN
    -- Aguardando avaliação: qualquer escolha. Liberado: só para a modalidade
    -- que ainda falta. Não liberado, alta ou interrompido: só a cliente marca.
    IF v_clinica THEN
      NULL;
    ELSIF v_situacao = 'LIBERADO' THEN
      IF v_lib_pil AND v_lib_fis THEN
        RAISE EXCEPTION 'Avaliação só para paciente aguardando avaliação: você já está liberado para pilates e fisioterapia';
      ELSIF NEW.avaliacao_para IN ('PILATES', 'AMBAS') AND v_lib_pil THEN
        RAISE EXCEPTION 'Você já está liberado para o pilates: escolha a avaliação de fisioterapia';
      ELSIF NEW.avaliacao_para IN ('FISIOTERAPIA', 'AMBAS') AND v_lib_fis THEN
        RAISE EXCEPTION 'Você já está liberado para a fisioterapia: escolha a avaliação de pilates';
      END IF;
    ELSIF v_situacao <> 'AGUARDANDO_AVALIACAO' THEN
      RAISE EXCEPTION 'Avaliação só para paciente aguardando avaliação';
    END IF;

    -- Uma avaliação pendente por modalidade (dá para marcar a de pilates e a
    -- de fisioterapia ao mesmo tempo)
    IF EXISTS (
      SELECT 1
        FROM agendamentos a
        JOIN horarios h ON h.id = a.horario_id
       WHERE a.paciente_id = NEW.paciente_id
         AND h.modalidade = 'AVALIACAO'
         AND a.status IN ('AGENDADO', 'CANCELAMENTO_SOLICITADO')
         AND (a.avaliacao_para = NEW.avaliacao_para OR 'AMBAS' IN (a.avaliacao_para, NEW.avaliacao_para))
    ) THEN
      RAISE EXCEPTION 'Paciente já tem uma avaliação pendente de %',
        CASE NEW.avaliacao_para WHEN 'PILATES' THEN 'pilates' WHEN 'FISIOTERAPIA' THEN 'fisioterapia' ELSE 'pilates ou fisioterapia' END;
    END IF;
  ELSIF v_clinica THEN
    NULL; -- a clínica agenda fisioterapia e pilates de qualquer paciente
  ELSIF v_situacao <> 'LIBERADO' THEN
    RAISE EXCEPTION 'Fisioterapia e pilates só para paciente liberado';
  ELSIF v_modalidade = 'PILATES' AND NOT v_lib_pil THEN
    RAISE EXCEPTION 'Você ainda não foi liberado para o pilates: faça a avaliação de pilates';
  ELSIF v_modalidade = 'FISIOTERAPIA' AND NOT v_lib_fis THEN
    RAISE EXCEPTION 'Você ainda não foi liberado para a fisioterapia: faça a avaliação de fisioterapia';
  END IF;

  -- Pilates regular: até 4 aulas por semana, em dias diferentes
  -- (reposição não entra na conta; a clínica pode passar do limite)
  IF v_modalidade = 'PILATES' AND NEW.reposicao_de IS NULL AND NOT v_clinica THEN
    IF EXISTS (
      SELECT 1
        FROM agendamentos a
        JOIN horarios h ON h.id = a.horario_id
       WHERE a.paciente_id = NEW.paciente_id
         AND h.modalidade = 'PILATES'
         AND NOT a.experimental
         AND a.reposicao_de IS NULL
         AND a.status <> 'CANCELADO'
         AND (h.inicio AT TIME ZONE 'America/Sao_Paulo')::date = (v_inicio AT TIME ZONE 'America/Sao_Paulo')::date
    ) THEN
      RAISE EXCEPTION 'Já existe uma aula de pilates sua neste dia';
    END IF;

    SELECT COUNT(*) INTO v_semana
      FROM agendamentos a
      JOIN horarios h ON h.id = a.horario_id
     WHERE a.paciente_id = NEW.paciente_id
       AND h.modalidade = 'PILATES'
       AND NOT a.experimental
       AND a.reposicao_de IS NULL
       AND a.status <> 'CANCELADO'
       AND date_trunc('week', h.inicio AT TIME ZONE 'America/Sao_Paulo')
         = date_trunc('week', v_inicio AT TIME ZONE 'America/Sao_Paulo');

    IF v_semana >= 4 THEN
      RAISE EXCEPTION 'Limite de 4 aulas de pilates por semana atingido';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Agendar num horário de exceção ------------------------------------------------------
-- Cria um horário só para este atendimento (vaga única; some se for cancelado)
-- e agenda o paciente nele. Só a clínica: a API liga fisio.pela_clinica antes.
CREATE OR REPLACE FUNCTION fn_agendar_extra_pela_clinica(
  p_paciente_id    UUID,
  p_modalidade     modalidade,
  p_inicio         TIMESTAMPTZ,
  p_minutos        INTEGER,
  p_experimental   BOOLEAN DEFAULT FALSE,
  p_avaliacao_para TEXT DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  v_horario UUID;
  v_id      UUID;
BEGIN
  IF NOT fn_pela_clinica() THEN
    RAISE EXCEPTION 'Só a clínica marca fora da agenda';
  END IF;
  IF p_minutos IS NULL OR p_minutos NOT BETWEEN 15 AND 180 THEN
    RAISE EXCEPTION 'O atendimento dura de 15 a 180 minutos';
  END IF;
  IF p_inicio <= now() THEN
    RAISE EXCEPTION 'Este horário já passou';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pacientes WHERE id = p_paciente_id) THEN
    RAISE EXCEPTION 'Paciente não encontrado';
  END IF;

  BEGIN
    -- Bloqueado ao criar: os alunos fixos não ocupam a vaga única do horário
    INSERT INTO horarios (modalidade, inicio, fim, capacidade, sob_demanda, excecao_funcionamento, bloqueado)
    VALUES (p_modalidade, p_inicio, p_inicio + make_interval(mins => p_minutos), 1, TRUE, TRUE, TRUE)
    RETURNING id INTO v_horario;
  EXCEPTION WHEN exclusion_violation THEN
    RAISE EXCEPTION 'Já existe outro atendimento neste horário: escolha outro início ou use o horário da agenda';
  END;
  UPDATE horarios SET bloqueado = FALSE WHERE id = v_horario;

  INSERT INTO agendamentos (paciente_id, horario_id, experimental, avaliacao_para)
  VALUES (p_paciente_id, v_horario, COALESCE(p_experimental, FALSE),
          CASE WHEN p_modalidade = 'AVALIACAO' THEN p_avaliacao_para::avaliacao_para END)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;

COMMIT;
