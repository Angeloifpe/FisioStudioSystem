-- =============================================================================
-- Conserto do banco local (rodar uma vez, pelo consertar-banco-local.bat)
--
-- O instalar.ps1 reaplicava sem querer as atualizações 011, 013, 015, 017, 018 e
-- 024 a cada execução (a checagem com acento falhava no Windows). Isso deixava:
--   - fn_avisar_falta_pilates na versão da 018 (o certo é a da 033);
--   - fn_valida_agendamento na versão da 024 (o certo é a da 034);
--   - a fisioterapia padrão em 30 min, com quem estava em 60 passado para 30
--     (o certo, desde a 021, é 60 min).
-- Este arquivo volta tudo para o estado das atualizações mais novas.
-- Não é migração: o banco da nuvem (publicar-banco.ps1) não tem esse problema.
-- =============================================================================

BEGIN;

-- Fisioterapia padrão de 60 min (021)
ALTER TABLE pacientes ALTER COLUMN duracao_fisioterapia_min SET DEFAULT 60;
UPDATE pacientes SET duracao_fisioterapia_min = 60 WHERE duracao_fisioterapia_min = 30;

-- Versão da 033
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

-- Versão da 034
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

COMMIT;
