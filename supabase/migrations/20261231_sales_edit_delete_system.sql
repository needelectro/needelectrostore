-- NEED ELECTRO ERP — Sales Edit, Correction, Soft-Delete, Cancellation & Immutable Activity Log
-- Strictly additive migration: preserves 100% of existing sales, payments, customers, and inventory records.

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS version                  INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_edited                BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS edited_at                TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_modified_by         TEXT,
  ADD COLUMN IF NOT EXISTS last_modified_by_id      TEXT,
  ADD COLUMN IF NOT EXISTS original_grand_total     NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS excess_paid_amount       NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_amount          NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS customer_credit_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_deleted               BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at               TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by               TEXT,
  ADD COLUMN IF NOT EXISTS deletion_reason          TEXT,
  ADD COLUMN IF NOT EXISTS stock_restored_on_delete BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cancelled_at             TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by             TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason      TEXT,
  ADD COLUMN IF NOT EXISTS updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_sales_is_deleted ON public.sales (is_deleted);

-- Backfill original_grand_total safely for existing historical sales where null
UPDATE public.sales
SET original_grand_total = grand_total
WHERE original_grand_total IS NULL;

-- Immutable Sales Activity History & Audit Log Table
CREATE TABLE IF NOT EXISTS public.sale_activity_logs (
  id                  TEXT PRIMARY KEY,
  sale_id             TEXT NOT NULL,
  invoice_number      TEXT NOT NULL,
  action              TEXT NOT NULL,
  previous_values     JSONB,
  updated_values      JSONB,
  previous_total      NUMERIC(12,2),
  revised_total       NUMERIC(12,2),
  stock_adjustments   JSONB,
  payment_adjustments JSONB,
  reason              TEXT,
  performed_by_id     TEXT NOT NULL,
  performed_by_name   TEXT NOT NULL,
  performed_by_role   TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sale_activity_sale_id ON public.sale_activity_logs (sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_activity_invoice ON public.sale_activity_logs (invoice_number);
CREATE INDEX IF NOT EXISTS idx_sale_activity_action ON public.sale_activity_logs (action);
CREATE INDEX IF NOT EXISTS idx_sale_activity_created ON public.sale_activity_logs (created_at DESC);

-- ============================================================================
-- SUPABASE ROW LEVEL SECURITY (RLS) & IMMUTABILITY TRIGGER
-- Prevents direct client tampering and blocks UPDATE/DELETE on sale_activity_logs.
-- ============================================================================
ALTER TABLE public.sale_activity_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'sale_activity_logs'
      AND policyname = 'deny_direct_client_access_sale_activity_logs'
  ) THEN
    CREATE POLICY deny_direct_client_access_sale_activity_logs
      ON public.sale_activity_logs
      FOR ALL
      TO anon, authenticated
      USING (FALSE)
      WITH CHECK (FALSE);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.prevent_sale_activity_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Sales activity history logs are immutable and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_mutate_sale_activity_logs ON public.sale_activity_logs;
CREATE TRIGGER trg_prevent_mutate_sale_activity_logs
  BEFORE UPDATE OR DELETE ON public.sale_activity_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_sale_activity_log_mutation();

-- ============================================================================
-- SEED GRANULAR SALES RBAC PERMISSIONS
-- ============================================================================
INSERT INTO public.permissions (id, module, action, label, description, is_sensitive) VALUES
  ('perm_sales_view',             'sales', 'view',             'View Sales & Invoices',          'View sales list, invoices, and billing summaries',                       FALSE),
  ('perm_sales_edit',             'sales', 'edit',             'Edit Sales Invoices',            'Edit invoice items, quantities, prices, discounts, and customer info',   TRUE),
  ('perm_sales_delete',           'sales', 'delete',           'Soft-Delete Sales',              'Soft-delete mistakenly created sales with reason and stock restoration', TRUE),
  ('perm_sales_cancel',           'sales', 'cancel',           'Cancel Sales Invoices',          'Cancel sales, reverse stock movements, and preserve payment history',    TRUE),
  ('perm_sales_restore',          'sales', 'restore',          'Restore Deleted Sales',          'Restore soft-deleted sales records with inventory re-validation',        TRUE),
  ('perm_sales_permanent_delete', 'sales', 'permanent_delete', 'Permanently Delete Sales',       'Permanently delete eligible sales with no financial/ledger history',     TRUE),
  ('perm_sales_view_history',     'sales', 'view_history',     'View Sales Activity History',    'Inspect immutable before/after edit, cancel, and deletion audit trail',  FALSE),
  ('perm_sales_manage_payments',  'sales', 'manage_payments',  'Manage Sale Payments & Refunds', 'Collect due payments, record customer refunds, and issue store credits', TRUE)
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description,
  is_sensitive = EXCLUDED.is_sensitive;
