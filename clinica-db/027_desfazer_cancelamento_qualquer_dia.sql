-- =============================================================================
-- 027 — Desfazer o "Cancelar o dia" também em dias que já passaram
--
-- A 026 só deixava desfazer de hoje em diante. A clínica pode desfazer o
-- cancelamento de qualquer dia (ex.: cancelou um dia da semana por engano).
-- Mesma função da 026, sem a trava de data.
-- =============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION fn_desfazer_cancelamento_dia(p_id UUID, p_desfeito_por UUID)
RETURNS TABLE (restaurados INTEGER, nao_restaurados INTEGER, horarios_desbloqueados INTEGER) AS $$
DECLARE
  v_c       cancelamentos_dia%ROWTYPE;
  v_ag      RECORD;
  v_ok      INTEGER := 0;
  v_nao     INTEGER := 0;
  v_desbloq INTEGER := 0;
BEGIN
  SELECT * INTO v_c FROM cancelamentos_dia WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancelamento não encontrado';
  END IF;
  IF v_c.desfeito_em IS NOT NULL THEN
    RAISE EXCEPTION 'Este cancelamento já foi desfeito';
  END IF;

  -- Desbloqueia primeiro: os agendamentos voltam para horários liberados
  UPDATE horarios SET bloqueado = FALSE WHERE id = ANY (v_c.horarios_bloqueados) AND bloqueado;
  GET DIAGNOSTICS v_desbloq = ROW_COUNT;

  FOR v_ag IN
    SELECT a.id, a.horario_id, a.status, a.motivo_cancelamento, h.capacidade
      FROM agendamentos a JOIN horarios h ON h.id = a.horario_id
     WHERE a.id = ANY (v_c.agendamento_ids)
     ORDER BY h.inicio
       FOR UPDATE OF a
  LOOP
    -- Só volta o que continua cancelado por este cancelamento, sem remarcação usada
    -- e com vaga no horário
    IF v_ag.status <> 'CANCELADO'
       OR v_ag.motivo_cancelamento IS DISTINCT FROM v_c.motivo
       OR EXISTS (SELECT 1 FROM agendamentos x WHERE (x.reposicao_de = v_ag.id OR x.remarcado_de = v_ag.id) AND x.status <> 'CANCELADO')
       OR (SELECT COUNT(*) FROM agendamentos o WHERE o.horario_id = v_ag.horario_id AND o.status <> 'CANCELADO') >= v_ag.capacidade
    THEN
      v_nao := v_nao + 1;
      CONTINUE;
    END IF;

    UPDATE agendamentos
       SET status = 'AGENDADO',
           cancelamento_decidido_por = NULL,
           motivo_cancelamento = NULL,
           reposicao_liberada = FALSE
     WHERE id = v_ag.id;

    INSERT INTO notificacoes (destinatario, paciente_id, agendamento_id, tipo, mensagem)
    SELECT 'PACIENTE', a.paciente_id, a.id, 'AGENDADO_PELA_CLINICA',
           format('A clínica desfez o cancelamento: sua %s continua marcada.', fn_descrever_agendamento(a.id))
      FROM agendamentos a WHERE a.id = v_ag.id;

    v_ok := v_ok + 1;
  END LOOP;

  UPDATE cancelamentos_dia SET desfeito_em = now(), desfeito_por = p_desfeito_por WHERE id = p_id;

  restaurados := v_ok;
  nao_restaurados := v_nao;
  horarios_desbloqueados := v_desbloq;
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql;

COMMIT;
