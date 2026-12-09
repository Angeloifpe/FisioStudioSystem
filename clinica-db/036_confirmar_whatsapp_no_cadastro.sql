-- =============================================================================
-- 036 - Confirmação do WhatsApp no cadastro
--
-- No pré-cadastro, o paciente recebe um código de 6 dígitos no WhatsApp e só
-- cria a conta depois de digitá-lo. Assim o telefone guardado é mesmo dele.
--
-- codigos_whatsapp guarda cada código enviado (só o hash, nunca o código), com
-- validade curta, número de tentativas erradas e quando foi usado. A API usa a
-- tabela também para limitar os envios (por telefone e por IP).
--
-- pacientes.telefone_verificado_em: quando o paciente confirmou o número.
-- Fica vazio para quem a clínica cadastrou ou para quem se cadastrou antes.
-- =============================================================================

BEGIN;

CREATE TABLE codigos_whatsapp (
  id           BIGSERIAL PRIMARY KEY,
  telefone     VARCHAR(20) NOT NULL,
  codigo_hash  TEXT        NOT NULL,
  ip           TEXT,
  tentativas   SMALLINT    NOT NULL DEFAULT 0,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em    TIMESTAMPTZ NOT NULL,
  usado_em     TIMESTAMPTZ,
  CONSTRAINT ck_codigos_whatsapp_telefone CHECK (telefone ~ '^\d{10,13}$'),
  CONSTRAINT ck_codigos_whatsapp_validade CHECK (expira_em > criado_em)
);
COMMENT ON TABLE codigos_whatsapp IS 'Códigos de confirmação do WhatsApp enviados no cadastro (só o hash).';
COMMENT ON COLUMN codigos_whatsapp.telefone IS 'Telefone só com dígitos, com 55 e DDD.';
COMMENT ON COLUMN codigos_whatsapp.tentativas IS 'Tentativas erradas; ao chegar no limite o código deixa de valer.';

CREATE INDEX ix_codigos_whatsapp_telefone ON codigos_whatsapp (telefone, criado_em DESC);
CREATE INDEX ix_codigos_whatsapp_ip ON codigos_whatsapp (ip, criado_em DESC);

ALTER TABLE pacientes ADD COLUMN telefone_verificado_em TIMESTAMPTZ;
COMMENT ON COLUMN pacientes.telefone_verificado_em IS 'Quando o paciente confirmou o WhatsApp com o código (vazio se não confirmou).';

COMMIT;
