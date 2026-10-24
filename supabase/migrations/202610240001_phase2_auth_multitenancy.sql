-- SCOUT-X Phase 2: Supabase Auth ownership and organization-level RLS.
-- Run in the Supabase SQL editor or through the Supabase migrations workflow.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
    org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'member',
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (org_id, user_id)
);

ALTER TABLE public.pipeline_runs
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.pipeline_runs
    ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;

-- Legacy MVP rows remain unowned (and therefore invisible under RLS) until an
-- administrator maps each row to its real auth.users UUID. Enforce NOT NULL
-- automatically on clean/new projects; existing data can be backfilled later.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.pipeline_runs WHERE user_id IS NULL) THEN
        ALTER TABLE public.pipeline_runs ALTER COLUMN user_id SET NOT NULL;
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_pipeline_runs_user_id ON public.pipeline_runs(user_id);
CREATE INDEX IF NOT EXISTS ix_pipeline_runs_organization_id ON public.pipeline_runs(organization_id);
CREATE INDEX IF NOT EXISTS ix_organization_members_user_id ON public.organization_members(user_id);

ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies FORCE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.research ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research FORCE ROW LEVEL SECURITY;
ALTER TABLE public.emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emails FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pipeline_runs_tenant_access ON public.pipeline_runs;
CREATE POLICY pipeline_runs_tenant_access ON public.pipeline_runs
    FOR ALL TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR organization_id IN (
            SELECT org_id FROM public.organization_members
            WHERE user_id = (SELECT auth.uid())
        )
    )
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND (
            organization_id IS NULL
            OR organization_id IN (
                SELECT org_id FROM public.organization_members
                WHERE user_id = (SELECT auth.uid())
            )
        )
    );

DROP POLICY IF EXISTS organization_members_self_read ON public.organization_members;
CREATE POLICY organization_members_self_read ON public.organization_members
    FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS organizations_member_read ON public.organizations;
CREATE POLICY organizations_member_read ON public.organizations
    FOR SELECT TO authenticated USING (
        id IN (
            SELECT org_id FROM public.organization_members
            WHERE user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS companies_via_pipeline_run ON public.companies;
CREATE POLICY companies_via_pipeline_run ON public.companies
    FOR ALL TO authenticated
    USING (pipeline_run_id IN (SELECT id FROM public.pipeline_runs))
    WITH CHECK (pipeline_run_id IN (SELECT id FROM public.pipeline_runs));

DROP POLICY IF EXISTS contacts_via_pipeline_run ON public.contacts;
CREATE POLICY contacts_via_pipeline_run ON public.contacts
    FOR ALL TO authenticated
    USING (pipeline_run_id IN (SELECT id FROM public.pipeline_runs))
    WITH CHECK (pipeline_run_id IN (SELECT id FROM public.pipeline_runs));

DROP POLICY IF EXISTS research_via_pipeline_run ON public.research;
CREATE POLICY research_via_pipeline_run ON public.research
    FOR ALL TO authenticated
    USING (pipeline_run_id IN (SELECT id FROM public.pipeline_runs))
    WITH CHECK (pipeline_run_id IN (SELECT id FROM public.pipeline_runs));

DROP POLICY IF EXISTS emails_via_pipeline_run ON public.emails;
CREATE POLICY emails_via_pipeline_run ON public.emails
    FOR ALL TO authenticated
    USING (pipeline_run_id IN (SELECT id FROM public.pipeline_runs))
    WITH CHECK (pipeline_run_id IN (SELECT id FROM public.pipeline_runs));

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pipeline_runs, public.companies,
    public.contacts, public.research, public.emails TO authenticated;
GRANT SELECT ON public.organizations, public.organization_members TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
