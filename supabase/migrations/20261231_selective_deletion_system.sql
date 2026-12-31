-- NEED ELECTRO ERP — Custom Selective Permanent Data Deletion Vault & RLS Policies
-- Creates immutable audit history and independent verified backup snapshot tables,
-- and enforces strict Supabase Row Level Security + non-deletable audit triggers.

CREATE TABLE IF NOT EXISTS public.selective_deletion_batches (
  id                  TEXT PRIMARY KEY,
  batch_id            TEXT NOT NULL UNIQUE,
  approval_token      TEXT NOT NULL UNIQUE,
  scope_hash          TEXT NOT NULL,
  super_admin_id      TEXT NOT NULL,
  super_admin_name    TEXT NOT NULL,
  super_admin_email   TEXT NOT NULL,
  selected_modules    JSONB NOT NULL DEFAULT '[]'::jsonb,
  selected_record_ids JSONB NOT NULL DEFAULT '{}'::jsonb,
  record_counts       JSONB NOT NULL DEFAULT '{}'::jsonb,
  backup_id           TEXT,
  backup_reference    TEXT,
  backup_checksum     TEXT,
  backup_verified     BOOLEAN NOT NULL DEFAULT FALSE,
  status              TEXT NOT NULL DEFAULT 'PREVIEWED',
  result_summary      JSONB,
  failure_reasons     JSONB,
  ip_address          TEXT,
  user_agent          TEXT,
  expires_at          TIMESTAMPTZ NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  executed_at         TIMESTAMPTZ,
  completed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sdb_batch_id ON public.selective_deletion_batches (batch_id);
CREATE INDEX IF NOT EXISTS idx_sdb_super_admin ON public.selective_deletion_batches (super_admin_id);
CREATE INDEX IF NOT EXISTS idx_sdb_status ON public.selective_deletion_batches (status);
CREATE INDEX IF NOT EXISTS idx_sdb_created_at ON public.selective_deletion_batches (created_at DESC);

CREATE TABLE IF NOT EXISTS public.selective_deletion_backups (
  id               TEXT PRIMARY KEY,
  batch_id         TEXT NOT NULL UNIQUE,
  filename         TEXT NOT NULL,
  storage_provider TEXT NOT NULL,
  storage_path     TEXT,
  checksum_sha256  TEXT NOT NULL,
  size_bytes       INTEGER NOT NULL,
  record_count     INTEGER NOT NULL,
  snapshot_payload JSONB NOT NULL,
  verified         BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at      TIMESTAMPTZ,
  created_by_id    TEXT NOT NULL,
  created_by_name  TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sd_backups_batch_id ON public.selective_deletion_backups (batch_id);
CREATE INDEX IF NOT EXISTS idx_sd_backups_created_at ON public.selective_deletion_backups (created_at DESC);

-- ============================================================================
-- SUPABASE ROW LEVEL SECURITY (RLS) POLICIES
-- Blocks all direct PostgREST anon/authenticated access; only server-side
-- backend with verified SUPER_ADMIN session (using DB owner / service role)
-- may access selective deletion audit & backup tables.
-- ============================================================================

ALTER TABLE public.selective_deletion_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.selective_deletion_backups ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'selective_deletion_batches'
      AND policyname = 'deny_direct_client_access_selective_deletion_batches'
  ) THEN
    CREATE POLICY deny_direct_client_access_selective_deletion_batches
      ON public.selective_deletion_batches
      FOR ALL
      TO public
      USING (FALSE)
      WITH CHECK (FALSE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'selective_deletion_backups'
      AND policyname = 'deny_direct_client_access_selective_deletion_backups'
  ) THEN
    CREATE POLICY deny_direct_client_access_selective_deletion_backups
      ON public.selective_deletion_backups
      FOR ALL
      TO public
      USING (FALSE)
      WITH CHECK (FALSE);
  END IF;
END $$;

-- Protect audit_logs with RLS if table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'audit_logs'
  ) THEN
    ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'audit_logs'
        AND policyname = 'deny_direct_client_access_audit_logs'
    ) THEN
      CREATE POLICY deny_direct_client_access_audit_logs
        ON public.audit_logs
        FOR ALL
        TO public
        USING (FALSE)
        WITH CHECK (FALSE);
    END IF;
  END IF;
END $$;

-- ============================================================================
-- IMMUTABILITY TRIGGER: Prevent deletion of selective deletion audit history
-- and verified pre-deletion backup snapshots.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_selective_deletion_audit_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Deletion audit history and verified backup snapshots are immutable and cannot be deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_delete_selective_deletion_batches ON public.selective_deletion_batches;
CREATE TRIGGER trg_prevent_delete_selective_deletion_batches
  BEFORE DELETE ON public.selective_deletion_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_selective_deletion_audit_delete();

DROP TRIGGER IF EXISTS trg_prevent_delete_selective_deletion_backups ON public.selective_deletion_backups;
CREATE TRIGGER trg_prevent_delete_selective_deletion_backups
  BEFORE DELETE ON public.selective_deletion_backups
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_selective_deletion_audit_delete();
