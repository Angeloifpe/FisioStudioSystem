-- =============================================================================
-- 030 - Pagamento confirmado do primeiro atendimento
--
-- Aula experimental de pilates e avaliação de fisioterapia são pagas antes.
-- O paciente escolhe o horário e o pagamento:
--   - Pix (simulado no sistema): o pagamento já fica confirmado;
--   - dinheiro ou cartão na clínica: o horário fica reservado e o atendimento
--     aparece como "Aguardando pagamento" até a clínica registrar o pagamento.
-- O status do agendamento continua AGENDADO (as regras de vagas, cancelamento
-- e remarcação não mudam); "aguardando pagamento" = primeiro atendimento
-- marcado sem pagamento confirmado.
-- =============================================================================

ALTER TABLE agendamentos
  ADD COLUMN pagamento_confirmado_em  TIMESTAMPTZ,
  ADD COLUMN pagamento_confirmado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL;

-- Pix já confirma o pagamento; na clínica, fica aguardando
CREATE OR REPLACE FUNCTION fn_escolher_pagamento(p_agendamento_id UUID, p_paciente_id UUID, p_forma pagamento_escolhido)
RETURNS VOID AS $$
DECLARE
  v_ag  RECORD;
BEGIN
  SELECT a.paciente_id, a.status, a.experimental, a.pagamento_confirmado_em, h.modalidade
    INTO v_ag
    FROM agendamentos a JOIN horarios h ON h.id = a.horario_id
   WHERE a.id = p_agendamento_id;

  IF NOT FOUND OR v_ag.paciente_id <> p_paciente_id THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;
  IF NOT (v_ag.experimental OR v_ag.modalidade = 'AVALIACAO') THEN
    RAISE EXCEPTION 'Forma de pagamento só para aula experimental ou avaliação';
  END IF;
  IF v_ag.status <> 'AGENDADO' THEN
    RAISE EXCEPTION 'Só é possível escolher o pagamento de um atendimento marcado';
  END IF;
  IF v_ag.pagamento_confirmado_em IS NOT NULL THEN
    RAISE EXCEPTION 'O pagamento deste atendimento já foi confirmado';
  END IF;

  UPDATE agendamentos
     SET pagamento_escolhido = p_forma,
         pagamento_escolhido_em = now(),
         pagamento_confirmado_em = CASE WHEN p_forma = 'PIX' THEN now() END
   WHERE id = p_agendamento_id;
END;
$$ LANGUAGE plpgsql;

-- Clínica registra que recebeu o pagamento (dinheiro ou cartão)
CREATE FUNCTION fn_confirmar_pagamento(p_agendamento_id UUID, p_por UUID) RETURNS VOID AS $$
DECLARE
  v_ag  RECORD;
BEGIN
  SELECT a.status, a.experimental, a.pagamento_confirmado_em, h.modalidade
    INTO v_ag
    FROM agendamentos a JOIN horarios h ON h.id = a.horario_id
   WHERE a.id = p_agendamento_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;
  IF NOT (v_ag.experimental OR v_ag.modalidade = 'AVALIACAO') THEN
    RAISE EXCEPTION 'Pagamento antecipado só para aula experimental ou avaliação';
  END IF;
  IF v_ag.status <> 'AGENDADO' THEN
    RAISE EXCEPTION 'Só é possível registrar o pagamento de um atendimento marcado';
  END IF;
  IF v_ag.pagamento_confirmado_em IS NOT NULL THEN
    RAISE EXCEPTION 'O pagamento deste atendimento já foi registrado';
  END IF;

  UPDATE agendamentos
     SET pagamento_confirmado_em = now(),
         pagamento_confirmado_por = p_por,
         pagamento_escolhido = COALESCE(pagamento_escolhido, 'NA_CLINICA'),
         pagamento_escolhido_em = COALESCE(pagamento_escolhido_em, now())
   WHERE id = p_agendamento_id;
END;
$$ LANGUAGE plpgsql;

-- Remarcação: o novo agendamento herda a escolha e a confirmação do anterior
CREATE OR REPLACE FUNCTION fn_herdar_pagamento_escolhido() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.pagamento_escolhido IS NULL AND COALESCE(NEW.remarcado_de, NEW.reposicao_de) IS NOT NULL THEN
    SELECT pagamento_escolhido, pagamento_escolhido_em, pagamento_confirmado_em, pagamento_confirmado_por
      INTO NEW.pagamento_escolhido, NEW.pagamento_escolhido_em, NEW.pagamento_confirmado_em, NEW.pagamento_confirmado_por
      FROM agendamentos WHERE id = COALESCE(NEW.remarcado_de, NEW.reposicao_de);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
