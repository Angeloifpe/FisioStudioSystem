-- =============================================================================
-- Só para banco na nuvem com Supabase (aplicado pelo publicar-banco.ps1).
--
-- O Supabase expõe o schema "public" numa API própria (PostgREST), acessível com
-- a chave pública "anon". Este script tira todo acesso dos papéis anon e
-- authenticated às tabelas, views, sequências e funções da clínica e liga o RLS
-- sem nenhuma política. A API da clínica conecta como dona das tabelas
-- (postgres), que não é afetada.
--
-- Pode rodar quantas vezes quiser. Num PostgreSQL sem esses papéis, não faz nada.
-- =============================================================================
DO $$
DECLARE
  r RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    RAISE NOTICE 'Papel anon não existe (não é Supabase): nada a fazer.';
    RETURN;
  END IF;

  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

  -- Funções da clínica (não as das extensões, como btree_gist)
  FOR r IN
    SELECT p.oid::regprocedure AS assinatura
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND NOT EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.assinatura);
  END LOOP;

  -- RLS ligado e sem políticas: nada passa pela API do Supabase
  FOR r IN
    SELECT c.oid::regclass AS tabela
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.tabela);
  END LOOP;
END
$$;
