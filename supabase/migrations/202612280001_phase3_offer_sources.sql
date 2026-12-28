-- SCOUT-X Phase 3: offer-aware drafts and sourced, scored results.
-- Run after 202610240001_phase2_auth_multitenancy.sql, before starting the
-- updated API. Idempotent; no RLS changes (same tables, same policies).

ALTER TABLE public.pipeline_runs
    ADD COLUMN IF NOT EXISTS offer text,
    ADD COLUMN IF NOT EXISTS sender_company text;

ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS sources jsonb,
    ADD COLUMN IF NOT EXISTS confidence double precision,
    ADD COLUMN IF NOT EXISTS icp_score integer,
    ADD COLUMN IF NOT EXISTS score_reasons jsonb;

ALTER TABLE public.contacts
    ADD COLUMN IF NOT EXISTS profile_url text,
    ADD COLUMN IF NOT EXISTS sources jsonb,
    ADD COLUMN IF NOT EXISTS confidence double precision;

ALTER TABLE public.research
    ADD COLUMN IF NOT EXISTS signals jsonb,
    ADD COLUMN IF NOT EXISTS sources jsonb,
    ADD COLUMN IF NOT EXISTS confidence double precision;

ALTER TABLE public.emails
    ADD COLUMN IF NOT EXISTS signal_used text,
    ADD COLUMN IF NOT EXISTS personalization_basis text;
