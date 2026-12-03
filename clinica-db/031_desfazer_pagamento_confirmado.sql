-- =============================================================================
-- 031 - Clínica volta o pagamento do primeiro atendimento para "não pago"
--
-- Na tela de pacientes (aguardando avaliação de fisioterapia / aula
-- experimental), a clínica marca o pagamento como pago ou não pago. Não pago,
-- o atendimento volta a "Aguardando pagamento" e sai de Atendimentos e Painel.
-- =============================================================================

CREATE FUNCTION fn_desfazer_pagamento(p_agendamento_id UUID) RETURNS VOID AS $$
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
    RAISE EXCEPTION 'Só é possível mudar o pagamento de um atendimento marcado';
  END IF;
  IF v_ag.pagamento_confirmado_em IS NULL THEN
    RAISE EXCEPTION 'Este atendimento já está como não pago';
  END IF;

  UPDATE agendamentos
     SET pagamento_confirmado_em = NULL, pagamento_confirmado_por = NULL
   WHERE id = p_agendamento_id;
END;
$$ LANGUAGE plpgsql;
