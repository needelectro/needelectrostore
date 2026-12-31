-- NEED ELECTRO — Dynamic Website Popup Banner Management System
-- Creates popup_banners table, Supabase RLS policies, and initial Happy New Year 2027 banner.

CREATE TABLE IF NOT EXISTS public.popup_banners (
  id                    TEXT PRIMARY KEY,
  title                 TEXT NOT NULL,
  heading               TEXT NOT NULL,
  subheading            TEXT,
  description           TEXT,
  desktop_image_url     TEXT,
  mobile_image_url      TEXT,
  cta_text              TEXT,
  cta_url               TEXT,
  secondary_cta_text    TEXT,
  secondary_cta_url     TEXT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  start_at              TIMESTAMPTZ,
  end_at                TIMESTAMPTZ,
  display_frequency     TEXT NOT NULL DEFAULT 'ONCE_PER_DAY',
  custom_interval_hours INTEGER NOT NULL DEFAULT 24,
  display_delay         INTEGER NOT NULL DEFAULT 1000,
  display_pages         JSONB NOT NULL DEFAULT '{"mode":"ALL","paths":[]}'::jsonb,
  priority              INTEGER NOT NULL DEFAULT 10,
  show_cta              BOOLEAN NOT NULL DEFAULT TRUE,
  show_secondary_cta    BOOLEAN NOT NULL DEFAULT TRUE,
  show_close_button     BOOLEAN NOT NULL DEFAULT TRUE,
  close_on_overlay_click BOOLEAN NOT NULL DEFAULT TRUE,
  overlay_opacity       NUMERIC(3,2) NOT NULL DEFAULT 0.65,
  animation_style       TEXT NOT NULL DEFAULT 'SCALE_FADE',
  target_audience       TEXT NOT NULL DEFAULT 'ALL',
  desktop_image_width   INTEGER DEFAULT 1200,
  desktop_image_height  INTEGER DEFAULT 480,
  mobile_image_width    INTEGER DEFAULT 800,
  mobile_image_height   INTEGER DEFAULT 520,
  show_logo             BOOLEAN NOT NULL DEFAULT TRUE,
  theme_style           TEXT NOT NULL DEFAULT 'FESTIVE_NEW_YEAR',
  created_by            TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_popup_banners_active ON public.popup_banners (is_active);
CREATE INDEX IF NOT EXISTS idx_popup_banners_priority ON public.popup_banners (priority DESC);
CREATE INDEX IF NOT EXISTS idx_popup_banners_schedule ON public.popup_banners (start_at, end_at);

-- ============================================================================
-- SUPABASE ROW LEVEL SECURITY (RLS)
-- Public visitors can only read active, currently scheduled banners.
-- All writes are restricted strictly to authenticated server-side admin APIs.
-- ============================================================================
ALTER TABLE public.popup_banners ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'popup_banners'
      AND policyname = 'public_read_active_popup_banners'
  ) THEN
    CREATE POLICY public_read_active_popup_banners
      ON public.popup_banners
      FOR SELECT
      TO anon, authenticated
      USING (
        is_active = TRUE
        AND (start_at IS NULL OR start_at <= NOW())
        AND (end_at IS NULL OR end_at >= NOW())
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'popup_banners'
      AND policyname = 'deny_public_write_popup_banners'
  ) THEN
    CREATE POLICY deny_public_write_popup_banners
      ON public.popup_banners
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (FALSE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'popup_banners'
      AND policyname = 'deny_public_update_popup_banners'
  ) THEN
    CREATE POLICY deny_public_update_popup_banners
      ON public.popup_banners
      FOR UPDATE
      TO anon, authenticated
      USING (FALSE)
      WITH CHECK (FALSE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'popup_banners'
      AND policyname = 'deny_public_delete_popup_banners'
  ) THEN
    CREATE POLICY deny_public_delete_popup_banners
      ON public.popup_banners
      FOR DELETE
      TO anon, authenticated
      USING (FALSE);
  END IF;
END $$;

-- ============================================================================
-- INITIAL DEFAULT BANNER: HAPPY NEW YEAR 2027 (Preconfigured & Ready)
-- Administrators can edit, replace, schedule, deactivate, or delete via Admin UI.
-- ============================================================================
INSERT INTO public.popup_banners (
  id,
  title,
  heading,
  subheading,
  description,
  desktop_image_url,
  mobile_image_url,
  cta_text,
  cta_url,
  secondary_cta_text,
  secondary_cta_url,
  is_active,
  start_at,
  end_at,
  display_frequency,
  custom_interval_hours,
  display_delay,
  display_pages,
  priority,
  show_cta,
  show_secondary_cta,
  show_close_button,
  close_on_overlay_click,
  overlay_opacity,
  animation_style,
  target_audience,
  desktop_image_width,
  desktop_image_height,
  mobile_image_width,
  mobile_image_height,
  show_logo,
  theme_style,
  created_by
) VALUES (
  'popup-hny-2027',
  'Happy New Year 2027 Celebration',
  'Happy New Year 2027!',
  'Start the New Year with Smarter Technology.',
  'Celebrate the New Year with NEED ELECTRO. Discover computers, laptops, gadgets, CCTV cameras, and trusted electrical solutions.',
  '/banners/happy-new-year-2027-desktop.svg',
  '/banners/happy-new-year-2027-mobile.svg',
  'Explore Products',
  '/shop',
  'Continue Shopping',
  '',
  TRUE,
  '2026-12-30T00:00:00Z',
  '2027-01-31T23:59:59Z',
  'ONCE_PER_DAY',
  24,
  1000,
  '{"mode":"ALL","paths":[]}'::jsonb,
  100,
  TRUE,
  TRUE,
  TRUE,
  TRUE,
  0.68,
  'SCALE_FADE',
  'ALL',
  1200,
  480,
  800,
  520,
  TRUE,
  'FESTIVE_NEW_YEAR',
  'System Default'
) ON CONFLICT (id) DO NOTHING;
