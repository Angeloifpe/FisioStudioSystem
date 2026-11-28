-- =============================================================================
-- 032 - Pix aguarda a confirmação da clínica; cancelar por falta de pagamento
--
-- O paciente paga o Pix e envia o comprovante pelo WhatsApp da clínica: o
-- pagamento fica aguardando a confirmação (antes, o Pix simulado já confirmava).
-- A clínica marca como pago (fn_confirmar_pagamento) ou como não pago: aí o
-- horário é cancelado com o motivo "Cancelado por não efetuação do pagamento"
-- e o paciente pode marcar de novo.
-- =============================================================================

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

  -- Pix ou na clínica: a confirmação é sempre da clínica
  UPDATE agendamentos
     SET pagamento_escolhido = p_forma, pagamento_escolhido_em = now()
   WHERE id = p_agendamento_id;
END;
$$ LANGUAGE plpgsql;

-- Clínica marca como não pago: o horário é cancelado e a vaga fica livre
CREATE FUNCTION fn_cancelar_sem_pagamento(p_agendamento_id UUID, p_por UUID) RETURNS VOID AS $$
DECLARE
  v_ag  RECORD;
BEGIN
  SELECT a.status, a.experimental, h.modalidade
    INTO v_ag
    FROM agendamentos a JOIN horarios h ON h.id = a.horario_id
   WHERE a.id = p_agendamento_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;
  IF NOT (v_ag.experimental OR v_ag.modalidade = 'AVALIACAO') THEN
    RAISE EXCEPTION 'Só aula experimental ou avaliação são pagas antes';
  END IF;
  IF v_ag.status <> 'AGENDADO' THEN
    RAISE EXCEPTION 'Só é possível cancelar um atendimento marcado';
  END IF;

  UPDATE agendamentos SET pagamento_confirmado_em = NULL, pagamento_confirmado_por = NULL
   WHERE id = p_agendamento_id;
  PERFORM fn_cancelar_pela_clinica(p_agendamento_id, p_por, 'Cancelado por não efetuação do pagamento', FALSE);
END;
$$ LANGUAGE plpgsql;
