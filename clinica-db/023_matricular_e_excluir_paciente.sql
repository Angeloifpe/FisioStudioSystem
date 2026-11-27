-- =============================================================================
-- 023 — Matricular paciente direto pela clínica e excluir paciente
--
-- Na tela a situação LIBERADO se chama "Matriculado".
--
-- fn_matricular_paciente: a clínica matricula o paciente em pilates e/ou
--   fisioterapia sem passar pela avaliação no sistema (ex.: avaliação feita
--   fora, retorno de quem teve alta). Vale para qualquer situação; se ele já
--   está matriculado, só atualiza as modalidades.
--
-- fn_excluir_paciente: apaga o paciente e TODOS os dados dele (agendamentos,
--   avaliações, evoluções, documentos, queixa, notificações, turmas fixas e o
--   login). Não tem volta.
-- =============================================================================
BEGIN;

CREATE FUNCTION fn_matricular_paciente(
  p_paciente_id  UUID,
  p_pilates      BOOLEAN,
  p_fisioterapia BOOLEAN,
  p_motivo       TEXT,
  p_alterado_por UUID
) RETURNS VOID AS $$
DECLARE
  v_atual situacao_paciente;
BEGIN
  IF NOT (p_pilates OR p_fisioterapia) THEN
    RAISE EXCEPTION 'Escolha pelo menos uma modalidade: pilates ou fisioterapia';
  END IF;

  SELECT situacao INTO v_atual FROM pacientes WHERE id = p_paciente_id FOR UPDATE;
  IF v_atual IS NULL THEN
    RAISE EXCEPTION 'Paciente não encontrado';
  END IF;

  UPDATE pacientes
     SET situacao = 'LIBERADO',
         liberado_pilates = p_pilates,
         liberado_fisioterapia = p_fisioterapia,
         nova_avaliacao_bloqueada = FALSE,
         nova_avaliacao_pedida_em = NULL
   WHERE id = p_paciente_id;

  IF v_atual <> 'LIBERADO' THEN
    INSERT INTO mudancas_situacao (paciente_id, situacao_anterior, situacao_nova, motivo, alterado_por)
    VALUES (p_paciente_id, v_atual, 'LIBERADO', p_motivo, p_alterado_por);
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION fn_excluir_paciente(p_paciente_id UUID) RETURNS VOID AS $$
DECLARE
  v_usuario UUID;
BEGIN
  SELECT usuario_id INTO v_usuario FROM pacientes WHERE id = p_paciente_id FOR UPDATE;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Paciente não encontrado';
  END IF;

  DELETE FROM notificacoes          WHERE paciente_id = p_paciente_id;
  DELETE FROM documentos            WHERE paciente_id = p_paciente_id;
  DELETE FROM registros_atendimento WHERE paciente_id = p_paciente_id;
  DELETE FROM avaliacoes            WHERE paciente_id = p_paciente_id;
  DELETE FROM mudancas_situacao     WHERE paciente_id = p_paciente_id;
  DELETE FROM queixas_pacientes     WHERE paciente_id = p_paciente_id;
  -- Remarcações e reposições apontam para outros agendamentos do mesmo paciente
  UPDATE agendamentos SET reposicao_de = NULL, remarcado_de = NULL WHERE paciente_id = p_paciente_id;
  DELETE FROM agendamentos          WHERE paciente_id = p_paciente_id;
  DELETE FROM pilates_fixos         WHERE paciente_id = p_paciente_id;
  DELETE FROM pacientes             WHERE id = p_paciente_id;

  -- O login do paciente pode aparecer como autor em registros de outros
  UPDATE agendamentos SET cancelamento_decidido_por = NULL WHERE cancelamento_decidido_por = v_usuario;
  UPDATE agendamentos SET pagamento_registrado_por = NULL WHERE pagamento_registrado_por = v_usuario;
  DELETE FROM mudancas_situacao WHERE alterado_por = v_usuario;
  DELETE FROM usuarios WHERE id = v_usuario;
END;
$$ LANGUAGE plpgsql;

COMMIT;
