-- =============================================================================
-- 033 - Novas regras da clínica
--
--   1. Prazo mínimo de 2 horas (era 24 h) para ter direito à remarcação; com
--      menos, o sistema recusa sozinho.
--   2. Pilates: a remarcação vale por 30 dias a partir da aula perdida. A
--      reposição não pode ser remarcada: cancelou ou faltou, conta como dada.
--   3. Fisioterapia: cancelada a qualquer tempo, conta como sessão feita; outra
--      sessão só paga. Com justificativa, a clínica libera a remarcação sem
--      cobrança (fn_liberar_remarcacao).
--   4. Aluno de pilates com horário flexível (não vem toda semana): marca aulas
--      avulsas sem turma fixa.
--   5. Fisioterapia na quarta à tarde: só horários abertos pela clínica.
--   6. O pagamento da avaliação/aula experimental só acompanha a remarcação; quem
--      cancela e marca outra paga de novo. Remarcar pela clínica mantém para
--      qual modalidade é a avaliação.
-- =============================================================================

BEGIN;

-- 1. Prazo ------------------------------------------------------------------------
ALTER TABLE config_clinica ALTER COLUMN antecedencia_aviso_falta_min SET DEFAULT 120;
UPDATE config_clinica SET antecedencia_aviso_falta_min = 120;

-- 2. Reposição ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_avisar_falta_pilates(
  p_agendamento_id UUID,
  p_paciente_id    UUID,
  p_motivo         TEXT DEFAULT NULL
) RETURNS BOOLEAN AS $$
DECLARE
  v_ag           agendamentos%ROWTYPE;
  v_inicio       TIMESTAMPTZ;
  v_fim          TIMESTAMPTZ;
  v_modalidade   modalidade;
  v_antecedencia INTEGER;
  v_no_prazo     BOOLEAN;
  v_nome         TEXT;
  v_remarcacao   BOOLEAN;
BEGIN
  SELECT a.* INTO v_ag FROM agendamentos a
   WHERE a.id = p_agendamento_id AND a.paciente_id = p_paciente_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;

  SELECT h.inicio, h.fim, h.modalidade INTO v_inicio, v_fim, v_modalidade FROM horarios h WHERE h.id = v_ag.horario_id;
  IF v_modalidade <> 'PILATES' OR v_ag.experimental THEN
    RAISE EXCEPTION 'O aviso de falta com remarcação vale para aula de pilates regular';
  END IF;
  IF v_ag.status <> 'AGENDADO' THEN
    RAISE EXCEPTION 'Esta aula não está mais agendada';
  END IF;
  IF v_fim <= now() THEN
    RAISE EXCEPTION 'Esta aula já terminou';
  END IF;

  SELECT antecedencia_aviso_falta_min INTO v_antecedencia FROM config_clinica;
  v_no_prazo := v_inicio - now() >= make_interval(mins => v_antecedencia);

  -- A reposição já é uma aula remarcada: cancelada a qualquer tempo, o direito acaba
  v_remarcacao := v_no_prazo AND v_ag.reposicao_de IS NULL;
  IF v_ag.reposicao_de IS NOT NULL THEN
    UPDATE agendamentos SET reposicao_liberada = FALSE WHERE id = v_ag.reposicao_de;
  END IF;

  UPDATE agendamentos
     SET status = 'CANCELADO',
         cancelamento_solicitado_em = now(),
         cancelado_fora_do_prazo = NOT v_remarcacao,
         motivo_cancelamento = COALESCE(NULLIF(trim(p_motivo), ''),
                                        CASE WHEN v_ag.reposicao_de IS NOT NULL THEN 'Aluno não vai à reposição: aula conta como dada'
                                             WHEN v_no_prazo THEN 'Aluno avisou que não vai'
                                             ELSE 'Aluno avisou em cima da hora: aula conta como dada' END),
         reposicao_liberada = v_no_prazo AND v_ag.reposicao_de IS NULL
   WHERE id = p_agendamento_id;

  SELECT nome_completo INTO v_nome FROM pacientes WHERE id = p_paciente_id;
  INSERT INTO notificacoes (destinatario, paciente_id, agendamento_id, tipo, mensagem)
  VALUES ('ADMIN', p_paciente_id, p_agendamento_id, 'FALTA_AVISADA',
          format('%s avisou que não vai à %s. A vaga foi liberada%s.',
                 v_nome, fn_descrever_agendamento(p_agendamento_id),
                 CASE WHEN v_remarcacao THEN ' e o aluno pode remarcar em até 30 dias'
                      WHEN v_ag.reposicao_de IS NOT NULL THEN ' (era uma reposição: a aula conta como dada, sem nova remarcação)'
                      WHEN NOT v_no_prazo THEN format(' (aviso com menos de %s: a aula conta como dada)', fn_texto_prazo(v_antecedencia))
                      ELSE '' END));

  RETURN v_remarcacao;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION fn_valida_prazo_reposicao() RETURNS TRIGGER AS $$
DECLARE
  v_perdida TIMESTAMPTZ;
  v_nova    TIMESTAMPTZ;
BEGIN
  IF NEW.reposicao_de IS NULL OR COALESCE(current_setting('fisio.pela_clinica', TRUE), '') = 'on' THEN
    RETURN NEW;
  END IF;
  SELECT h.inicio INTO v_perdida FROM agendamentos a JOIN horarios h ON h.id = a.horario_id WHERE a.id = NEW.reposicao_de;
  SELECT inicio INTO v_nova FROM horarios WHERE id = NEW.horario_id;
  IF (v_nova AT TIME ZONE 'America/Sao_Paulo')::date > (v_perdida AT TIME ZONE 'America/Sao_Paulo')::date + 30 THEN
    RAISE EXCEPTION 'A remarcação vale por 30 dias: escolha um horário até %',
      to_char((v_perdida AT TIME ZONE 'America/Sao_Paulo')::date + 30, 'DD/MM/YYYY');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_valida_prazo_reposicao
  BEFORE INSERT ON agendamentos
  FOR EACH ROW EXECUTE FUNCTION fn_valida_prazo_reposicao();

-- 3. Fisioterapia, avaliação e aula experimental --------------------------------------
CREATE OR REPLACE FUNCTION fn_cancelar_pelo_paciente(
  p_agendamento_id UUID,
  p_paciente_id    UUID,
  p_motivo         TEXT DEFAULT NULL
) RETURNS BOOLEAN AS $$
DECLARE
  v_ag           agendamentos%ROWTYPE;
  v_inicio       TIMESTAMPTZ;
  v_fim          TIMESTAMPTZ;
  v_modalidade   modalidade;
  v_antecedencia INTEGER;
  v_no_prazo     BOOLEAN;
  v_nome         TEXT;
BEGIN
  SELECT a.* INTO v_ag FROM agendamentos a
   WHERE a.id = p_agendamento_id AND a.paciente_id = p_paciente_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;

  SELECT h.inicio, h.fim, h.modalidade INTO v_inicio, v_fim, v_modalidade FROM horarios h WHERE h.id = v_ag.horario_id;
  IF v_modalidade = 'PILATES' AND NOT v_ag.experimental THEN
    RAISE EXCEPTION 'Aula de pilates é cancelada pelo aviso de falta';
  END IF;
  IF v_ag.status <> 'AGENDADO' THEN
    RAISE EXCEPTION 'Este atendimento não está mais agendado';
  END IF;
  IF v_fim <= now() THEN
    RAISE EXCEPTION 'Este atendimento já terminou';
  END IF;
  IF v_ag.experimental AND v_ag.pago_em IS NOT NULL THEN
    RAISE EXCEPTION 'Aula experimental paga não pode ser desmarcada';
  END IF;

  SELECT antecedencia_aviso_falta_min INTO v_antecedencia FROM config_clinica;
  -- Fisioterapia: cancelada a qualquer tempo, conta como sessão feita
  v_no_prazo := v_modalidade <> 'FISIOTERAPIA' AND v_inicio - now() >= make_interval(mins => v_antecedencia);

  -- Era uma remarcação (reposição): o direito acaba
  IF v_ag.reposicao_de IS NOT NULL THEN
    UPDATE agendamentos SET reposicao_liberada = FALSE WHERE id = v_ag.reposicao_de;
  END IF;

  UPDATE agendamentos
     SET status = 'CANCELADO',
         cancelamento_solicitado_em = now(),
         cancelado_fora_do_prazo = NOT v_no_prazo,
         motivo_cancelamento = COALESCE(NULLIF(trim(p_motivo), ''),
                                        CASE WHEN v_no_prazo THEN 'Cancelado pelo paciente'
                                             ELSE 'Cancelado pelo paciente fora do prazo' END),
         reposicao_liberada = FALSE
   WHERE id = p_agendamento_id;

  SELECT nome_completo INTO v_nome FROM pacientes WHERE id = p_paciente_id;
  INSERT INTO notificacoes (destinatario, paciente_id, agendamento_id, tipo, mensagem)
  VALUES ('ADMIN', p_paciente_id, p_agendamento_id, 'FALTA_AVISADA',
          format('%s cancelou a %s %s.', v_nome, fn_descrever_agendamento(p_agendamento_id),
                 CASE WHEN v_modalidade = 'FISIOTERAPIA' THEN '(conta como sessão feita)'
                      WHEN v_no_prazo THEN '(sem devolução do valor)'
                      ELSE format('(fora do prazo de %s: a consulta será cobrada)', fn_texto_prazo(v_antecedencia)) END));

  RETURN v_no_prazo;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_remarcar_pelo_paciente(
  p_agendamento_id  UUID,
  p_paciente_id     UUID,
  p_novo_horario_id UUID DEFAULT NULL,
  p_novo_inicio     TIMESTAMPTZ DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  v_ag           agendamentos%ROWTYPE;
  v_h            horarios%ROWTYPE;
  v_nova_mod     modalidade;
  v_novo_inicio  TIMESTAMPTZ;
  v_antecedencia INTEGER;
  v_no_prazo     BOOLEAN;
  v_duracao      INTEGER;
  v_novo_id      UUID;
  v_nome         TEXT;
BEGIN
  SELECT a.* INTO v_ag FROM agendamentos a
   WHERE a.id = p_agendamento_id AND a.paciente_id = p_paciente_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;
  SELECT * INTO v_h FROM horarios WHERE id = v_ag.horario_id;

  IF v_ag.status <> 'AGENDADO' THEN
    RAISE EXCEPTION 'Este atendimento não está mais agendado';
  END IF;
  IF v_h.fim <= now() THEN
    RAISE EXCEPTION 'Este atendimento já terminou';
  END IF;
  IF v_h.modalidade = 'PILATES' AND NOT v_ag.experimental THEN
    RAISE EXCEPTION 'No pilates, avise a falta com antecedência para ganhar a remarcação';
  END IF;
  IF v_ag.experimental AND v_ag.pago_em IS NOT NULL THEN
    RAISE EXCEPTION 'Aula experimental paga não pode ser remarcada';
  END IF;

  IF p_novo_inicio IS NOT NULL THEN
    -- início livre: só a fisioterapia (o horário é criado com a mesma duração)
    IF v_h.modalidade <> 'FISIOTERAPIA' THEN
      RAISE EXCEPTION 'Só a fisioterapia é remarcada pelo início; nas outras escolha um horário aberto';
    END IF;
    v_novo_inicio := p_novo_inicio;
  ELSE
    IF p_novo_horario_id IS NULL THEN RAISE EXCEPTION 'Escolha o novo horário'; END IF;
    IF p_novo_horario_id = v_ag.horario_id THEN RAISE EXCEPTION 'O novo horário é igual ao atual'; END IF;
    SELECT modalidade, inicio INTO v_nova_mod, v_novo_inicio FROM horarios WHERE id = p_novo_horario_id;
    IF v_nova_mod IS NULL THEN RAISE EXCEPTION 'Novo horário não encontrado'; END IF;
    IF v_nova_mod <> v_h.modalidade THEN RAISE EXCEPTION 'Só é possível remarcar para um horário da mesma modalidade'; END IF;
  END IF;
  IF v_novo_inicio <= now() THEN
    RAISE EXCEPTION 'O novo horário já passou';
  END IF;

  SELECT antecedencia_aviso_falta_min INTO v_antecedencia FROM config_clinica;
  v_no_prazo := v_h.modalidade <> 'FISIOTERAPIA' AND v_h.inicio - now() >= make_interval(mins => v_antecedencia);
  -- Avaliação e aula experimental: com menos que o prazo, a remarcação é recusada na hora
  IF v_h.modalidade <> 'FISIOTERAPIA' AND NOT v_no_prazo THEN
    RAISE EXCEPTION 'Faltam menos de % para o atendimento: não é mais possível remarcar', fn_texto_prazo(v_antecedencia);
  END IF;
  v_duracao := extract(epoch FROM v_h.fim - v_h.inicio)::INTEGER / 60;

  -- Era uma remarcação (reposição): o direito acaba
  IF v_ag.reposicao_de IS NOT NULL THEN
    UPDATE agendamentos SET reposicao_liberada = FALSE WHERE id = v_ag.reposicao_de;
  END IF;

  -- Cancela primeiro: o horário (ou o tempo sob demanda) volta a ficar livre
  UPDATE agendamentos
     SET status = 'CANCELADO',
         cancelamento_solicitado_em = now(),
         cancelado_fora_do_prazo = NOT v_no_prazo,
         motivo_cancelamento = CASE WHEN v_h.modalidade = 'FISIOTERAPIA' THEN 'Remarcado pelo paciente: sessão conta como feita'
                                    WHEN v_no_prazo THEN 'Remarcado pelo paciente'
                                    ELSE 'Remarcado pelo paciente fora do prazo' END,
         reposicao_liberada = FALSE
   WHERE id = p_agendamento_id;

  PERFORM set_config('fisio.remarcando', 'on', TRUE);
  IF p_novo_inicio IS NOT NULL THEN
    v_novo_id := fn_agendar_fisioterapia(p_paciente_id, v_novo_inicio, v_duracao, NULL, p_agendamento_id);
  ELSE
    -- O gatilho trg_valida_agendamento confere vagas, bloqueio e situação
    INSERT INTO agendamentos (paciente_id, horario_id, experimental, avaliacao_para, remarcado_de)
    VALUES (p_paciente_id, p_novo_horario_id, v_ag.experimental, v_ag.avaliacao_para, p_agendamento_id)
    RETURNING id INTO v_novo_id;
  END IF;

  PERFORM set_config('fisio.remarcando', 'off', TRUE);

  SELECT nome_completo INTO v_nome FROM pacientes WHERE id = p_paciente_id;
  INSERT INTO notificacoes (destinatario, paciente_id, agendamento_id, tipo, mensagem)
  VALUES ('ADMIN', p_paciente_id, v_novo_id, 'REPOSICAO_MARCADA',
          format('%s remarcou a %s para %s %s.', v_nome, fn_descrever_agendamento(p_agendamento_id),
                 fn_descrever_agendamento(v_novo_id),
                 CASE WHEN v_h.modalidade = 'FISIOTERAPIA' THEN '(a sessão anterior conta como feita e a nova é paga)'
                      WHEN v_no_prazo THEN '(dentro do prazo)'
                      ELSE format('(fora do prazo de %s: a consulta antiga será cobrada)', fn_texto_prazo(v_antecedencia)) END));

  RETURN v_novo_id;
END;
$$ LANGUAGE plpgsql;

-- Clínica aceita a justificativa: remarcação sem cobrança, válida por 30 dias
CREATE FUNCTION fn_liberar_remarcacao(p_agendamento_id UUID) RETURNS VOID AS $$
DECLARE
  v_ag     agendamentos%ROWTYPE;
  v_inicio TIMESTAMPTZ;
  v_mod    modalidade;
BEGIN
  SELECT * INTO v_ag FROM agendamentos WHERE id = p_agendamento_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;
  SELECT inicio, modalidade INTO v_inicio, v_mod FROM horarios WHERE id = v_ag.horario_id;
  IF v_ag.status <> 'CANCELADO' OR v_ag.cancelado_fora_do_prazo IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Só dá para liberar a remarcação de um atendimento cancelado pelo paciente que conta como dado';
  END IF;
  IF v_mod = 'AVALIACAO' OR v_ag.experimental THEN
    RAISE EXCEPTION 'Avaliação e aula experimental não têm remarcação depois de canceladas';
  END IF;
  IF v_ag.reposicao_de IS NOT NULL THEN
    RAISE EXCEPTION 'Reposição não pode ser remarcada';
  END IF;
  IF EXISTS (SELECT 1 FROM agendamentos x WHERE (x.remarcado_de = v_ag.id OR x.reposicao_de = v_ag.id) AND x.status <> 'CANCELADO') THEN
    RAISE EXCEPTION 'Este atendimento já foi remarcado';
  END IF;
  IF (now() AT TIME ZONE 'America/Sao_Paulo')::date > (v_inicio AT TIME ZONE 'America/Sao_Paulo')::date + 30 THEN
    RAISE EXCEPTION 'Já passaram os 30 dias para remarcar este atendimento';
  END IF;

  UPDATE agendamentos SET reposicao_liberada = TRUE, cancelado_fora_do_prazo = FALSE WHERE id = v_ag.id;
  INSERT INTO notificacoes (destinatario, paciente_id, agendamento_id, tipo, mensagem)
  VALUES ('PACIENTE', v_ag.paciente_id, v_ag.id, 'CANCELADO_PELA_CLINICA',
          format('A clínica liberou a remarcação sem cobrança da %s. Use em até 30 dias da data original.', fn_descrever_agendamento(v_ag.id)));
END;
$$ LANGUAGE plpgsql;

-- 4. Horário flexível ------------------------------------------------------------------
ALTER TABLE pacientes ADD COLUMN pilates_flexivel BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN pacientes.pilates_flexivel IS
  'Aluno que não vem toda semana (ex.: viaja): marca aulas avulsas de pilates sem turma fixa.';

-- 5. Quarta à tarde --------------------------------------------------------------------
ALTER TABLE horarios ADD COLUMN excecao_funcionamento BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION fn_horario_no_funcionamento() RETURNS TRIGGER AS $$
DECLARE
  v_dia    SMALLINT := fn_dia_semana(NEW.inicio);
  v_faixas TEXT;
BEGIN
  -- Exceção aberta pela clínica: fisioterapia na quarta-feira à tarde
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

CREATE OR REPLACE FUNCTION fn_agendamento_no_funcionamento() RETURNS TRIGGER AS $$
DECLARE
  v_inicio TIMESTAMPTZ;
  v_fim    TIMESTAMPTZ;
  v_exc    BOOLEAN;
BEGIN
  SELECT inicio, fim, excecao_funcionamento INTO v_inicio, v_fim, v_exc FROM horarios WHERE id = NEW.horario_id;
  IF v_inicio IS NOT NULL AND NOT v_exc AND NOT fn_dentro_do_funcionamento(v_inicio, v_fim) THEN
    RAISE EXCEPTION 'Este horário está fora do horário de funcionamento da clínica';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 6. Pagamento só acompanha a remarcação --------------------------------------------------
CREATE OR REPLACE FUNCTION fn_remarcar_agendamento(
  p_agendamento_id   UUID,
  p_novo_horario_id  UUID,
  p_remarcado_por    UUID
) RETURNS UUID AS $$
DECLARE
  v_atual           agendamentos%ROWTYPE;
  v_modalidade      modalidade;
  v_nova_modalidade modalidade;
  v_novo_inicio     TIMESTAMPTZ;
  v_novo_id         UUID;
BEGIN
  SELECT a.* INTO v_atual
    FROM agendamentos a
   WHERE a.id = p_agendamento_id
     AND a.status IN ('AGENDADO', 'CANCELAMENTO_SOLICITADO')
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado ou já cancelado/realizado';
  END IF;

  IF v_atual.horario_id = p_novo_horario_id THEN
    RAISE EXCEPTION 'O novo horário é igual ao atual';
  END IF;

  SELECT modalidade INTO v_modalidade FROM horarios WHERE id = v_atual.horario_id;
  SELECT modalidade, inicio INTO v_nova_modalidade, v_novo_inicio FROM horarios WHERE id = p_novo_horario_id;

  IF v_nova_modalidade IS NULL THEN
    RAISE EXCEPTION 'Novo horário não encontrado';
  END IF;
  IF v_nova_modalidade <> v_modalidade THEN
    RAISE EXCEPTION 'Só é possível remarcar para um horário da mesma modalidade';
  END IF;
  IF v_novo_inicio <= now() THEN
    RAISE EXCEPTION 'O novo horário já passou';
  END IF;

  UPDATE agendamentos
     SET status = 'CANCELADO',
         cancelamento_decidido_por = p_remarcado_por,
         motivo_cancelamento = 'Remarcado pela clínica'
   WHERE id = p_agendamento_id;

  PERFORM set_config('fisio.remarcando', 'on', TRUE);
  -- O gatilho trg_valida_agendamento confere vagas, bloqueio e situação
  INSERT INTO agendamentos (paciente_id, horario_id, experimental, avaliacao_para, reposicao_de, remarcado_de,
                            pago_em, forma_pagamento, pagamento_registrado_por)
  VALUES (v_atual.paciente_id, p_novo_horario_id, v_atual.experimental, v_atual.avaliacao_para, v_atual.reposicao_de, p_agendamento_id,
          v_atual.pago_em, v_atual.forma_pagamento, v_atual.pagamento_registrado_por)
  RETURNING id INTO v_novo_id;

  PERFORM set_config('fisio.remarcando', 'off', TRUE);
  RETURN v_novo_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_herdar_pagamento_escolhido() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.pagamento_escolhido IS NULL AND NEW.remarcado_de IS NOT NULL
     AND COALESCE(current_setting('fisio.remarcando', TRUE), '') = 'on' THEN
    SELECT pagamento_escolhido, pagamento_escolhido_em, pagamento_confirmado_em, pagamento_confirmado_por
      INTO NEW.pagamento_escolhido, NEW.pagamento_escolhido_em, NEW.pagamento_confirmado_em, NEW.pagamento_confirmado_por
      FROM agendamentos WHERE id = NEW.remarcado_de;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
