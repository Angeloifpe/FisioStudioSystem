-- =============================================================================
-- 028 - Forma de pagamento escolhida pelo paciente
--
-- Ao marcar a aula experimental de pilates ou a avaliação de fisioterapia, o
-- paciente escolhe como vai pagar: na clínica (dinheiro ou cartão) ou por Pix.
-- A escolha fica no agendamento para a clínica ver. Não é o mesmo que o
-- pagamento registrado pela clínica (pago_em/forma_pagamento, migração 009):
-- a escolha não confirma pagamento nem impede o cancelamento.
-- Se o atendimento for remarcado, a escolha passa para o novo agendamento.
-- =============================================================================

CREATE TYPE pagamento_escolhido AS ENUM ('NA_CLINICA', 'PIX');

ALTER TABLE agendamentos
  ADD COLUMN pagamento_escolhido    pagamento_escolhido,
  ADD COLUMN pagamento_escolhido_em TIMESTAMPTZ;

-- Paciente escolhe (ou troca) a forma de pagamento do próprio atendimento
CREATE FUNCTION fn_escolher_pagamento(p_agendamento_id UUID, p_paciente_id UUID, p_forma pagamento_escolhido)
RETURNS VOID AS $$
DECLARE
  v_ag  RECORD;
BEGIN
  SELECT a.paciente_id, a.status, a.experimental, h.modalidade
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

  UPDATE agendamentos
     SET pagamento_escolhido = p_forma, pagamento_escolhido_em = now()
   WHERE id = p_agendamento_id;
END;
$$ LANGUAGE plpgsql;

-- Remarcação: o novo agendamento herda a escolha do anterior
CREATE FUNCTION fn_herdar_pagamento_escolhido() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.pagamento_escolhido IS NULL AND COALESCE(NEW.remarcado_de, NEW.reposicao_de) IS NOT NULL THEN
    SELECT pagamento_escolhido, pagamento_escolhido_em
      INTO NEW.pagamento_escolhido, NEW.pagamento_escolhido_em
      FROM agendamentos WHERE id = COALESCE(NEW.remarcado_de, NEW.reposicao_de);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_herdar_pagamento_escolhido
  BEFORE INSERT ON agendamentos
  FOR EACH ROW EXECUTE FUNCTION fn_herdar_pagamento_escolhido();
