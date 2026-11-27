-- =============================================================================
-- 022 — Documentos do paciente (tela Documentos da clínica)
--
-- Evolução da sessão, contratos (regras e distrato), termo de consentimento e
-- autorização de uso de imagem. O conteúdo de cada formulário fica em "dados"
-- (JSON), porque os modelos dos termos e contratos ainda vão mudar.
--
-- status: RASCUNHO enquanto a clínica edita; GERADO quando o PDF foi gerado
-- (o documento gerado continua podendo ser reaberto e gerado de novo).
-- =============================================================================
CREATE TYPE tipo_documento AS ENUM ('EVOLUCAO', 'CONTRATO_REGRAS', 'CONTRATO_DISTRATO', 'TERMO_CONSENTIMENTO', 'AUTORIZACAO_FOTO');
CREATE TYPE status_documento AS ENUM ('RASCUNHO', 'GERADO');

CREATE TABLE documentos (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id     UUID NOT NULL REFERENCES pacientes(id),
  tipo            tipo_documento NOT NULL,
  status          status_documento NOT NULL DEFAULT 'RASCUNHO',
  data_documento  DATE NOT NULL,
  dados           JSONB NOT NULL DEFAULT '{}'::jsonb,
  criado_por      UUID NOT NULL REFERENCES usuarios(id),
  gerado_em       TIMESTAMPTZ,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_documentos_paciente
  ON documentos (paciente_id, data_documento DESC, criado_em DESC);

CREATE TRIGGER trg_documentos_atualizado
  BEFORE UPDATE ON documentos
  FOR EACH ROW EXECUTE FUNCTION fn_atualiza_timestamp();
