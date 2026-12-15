-- ============================================================================
-- Migration: NexusConnect Phase 0 — Universal Integration Engine
-- Additive multi-tenant connection registry, resources, encrypted credentials,
-- webhook endpoints, normalized events, durable job queue, and delivery logs.
-- Preserves all existing CRM, ERP, SEO, Shorts Studio, and automation tables.
-- ============================================================================

begin;

-- Safe updated_at trigger helper for NexusConnect tables
create or replace function public.nexusconnect_set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

-- ============================================================================
-- 1. INTEGRATION CONNECTIONS (Multi-tenant registry: N connections per provider)
-- ============================================================================
create table if not exists public.integration_connections (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    provider text not null, -- e.g. 'website_sdk', 'meta_social', 'generic_webhook', 'mautic', 'resend', 'google', 'n8n', 'slack'
    category text not null default 'external', -- 'website' | 'social' | 'webhook' | 'marketing' | 'email' | 'analytics' | 'external'
    name text not null,
    status text not null default 'pending' check (status in ('pending', 'connected', 'paused', 'error', 'disconnected')),
    health_status text not null default 'unknown' check (health_status in ('unknown', 'healthy', 'degraded', 'unhealthy')),
    external_account_id text,
    config jsonb not null default '{}'::jsonb,
    metadata jsonb not null default '{}'::jsonb,
    last_synced_at timestamptz,
    last_health_check_at timestamptz,
    last_error text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_nc_connections_workspace_provider
    on public.integration_connections(workspace_id, provider);
create index if not exists idx_nc_connections_workspace_status
    on public.integration_connections(workspace_id, status);

drop trigger if exists trg_nc_connections_updated_at on public.integration_connections;
create trigger trg_nc_connections_updated_at
    before update on public.integration_connections
    for each row execute function public.nexusconnect_set_updated_at();

-- ============================================================================
-- 2. INTEGRATION RESOURCES (Websites, Facebook Pages, IG Accounts, Webhooks)
-- ============================================================================
create table if not exists public.integration_resources (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    connection_id uuid not null references public.integration_connections(id) on delete cascade,
    resource_type text not null check (resource_type in (
        'website',
        'facebook_page',
        'instagram_account',
        'webhook',
        'external_api',
        'ad_account',
        'analytics_property'
    )),
    external_id text not null,
    name text not null,
    identifier text, -- domain URL, page username, IG handle, or endpoint slug
    status text not null default 'active' check (status in ('active', 'paused', 'disconnected', 'error')),
    config jsonb not null default '{}'::jsonb,
    metadata jsonb not null default '{}'::jsonb,
    last_synced_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint uq_nc_resource_per_connection unique (workspace_id, connection_id, resource_type, external_id)
);

create index if not exists idx_nc_resources_workspace_type
    on public.integration_resources(workspace_id, resource_type);
create index if not exists idx_nc_resources_connection
    on public.integration_resources(connection_id);

drop trigger if exists trg_nc_resources_updated_at on public.integration_resources;
create trigger trg_nc_resources_updated_at
    before update on public.integration_resources
    for each row execute function public.nexusconnect_set_updated_at();

-- ============================================================================
-- 3. INTEGRATION CREDENTIALS (Encrypted tokens, API keys & secrets)
-- ============================================================================
create table if not exists public.integration_credentials (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    connection_id uuid not null references public.integration_connections(id) on delete cascade,
    resource_id uuid references public.integration_resources(id) on delete cascade,
    auth_type text not null check (auth_type in ('oauth2', 'api_key', 'hmac', 'bearer', 'basic')),
    encrypted_access_token text,
    encrypted_refresh_token text,
    encrypted_api_key text,
    encrypted_secret text,
    api_key_hash text, -- SHA-256 hex digest for constant-time API key lookup without exposing plaintext
    key_hint text, -- Masked preview e.g. 'nc_live_••••9f2a'
    token_expires_at timestamptz,
    scopes text[] not null default '{}',
    rotated_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_nc_credentials_connection
    on public.integration_credentials(connection_id);
create index if not exists idx_nc_credentials_workspace
    on public.integration_credentials(workspace_id);
create unique index if not exists idx_nc_credentials_api_key_hash
    on public.integration_credentials(api_key_hash)
    where api_key_hash is not null;

drop trigger if exists trg_nc_credentials_updated_at on public.integration_credentials;
create trigger trg_nc_credentials_updated_at
    before update on public.integration_credentials
    for each row execute function public.nexusconnect_set_updated_at();

-- ============================================================================
-- 4. INTEGRATION WEBHOOK ENDPOINTS (Inbound verified endpoints)
-- ============================================================================
create table if not exists public.integration_webhook_endpoints (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    connection_id uuid references public.integration_connections(id) on delete set null,
    resource_id uuid references public.integration_resources(id) on delete set null,
    slug text not null unique,
    name text not null,
    provider text not null default 'generic_webhook',
    signing_secret_encrypted text not null,
    verify_token_encrypted text,
    signature_header text not null default 'x-nexusconnect-signature',
    status text not null default 'active' check (status in ('active', 'paused', 'revoked')),
    allowed_events text[] not null default '{}',
    last_received_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_nc_webhooks_workspace
    on public.integration_webhook_endpoints(workspace_id);
create index if not exists idx_nc_webhooks_slug
    on public.integration_webhook_endpoints(slug);

drop trigger if exists trg_nc_webhooks_updated_at on public.integration_webhook_endpoints;
create trigger trg_nc_webhooks_updated_at
    before update on public.integration_webhook_endpoints
    for each row execute function public.nexusconnect_set_updated_at();

-- ============================================================================
-- 5. INTEGRATION EVENTS (Normalized events + idempotency deduplication)
-- ============================================================================
create table if not exists public.integration_events (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    connection_id uuid references public.integration_connections(id) on delete set null,
    resource_id uuid references public.integration_resources(id) on delete set null,
    provider text not null,
    event_type text not null,
    external_event_id text,
    idempotency_key text not null,
    normalized_payload jsonb not null default '{}'::jsonb,
    raw_payload jsonb not null default '{}'::jsonb,
    status text not null default 'received' check (status in (
        'received',
        'normalized',
        'dispatched',
        'processed',
        'failed',
        'duplicate'
    )),
    processed_at timestamptz,
    error_message text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint uq_nc_events_workspace_idempotency unique (workspace_id, idempotency_key)
);

create index if not exists idx_nc_events_workspace_created
    on public.integration_events(workspace_id, created_at desc);
create index if not exists idx_nc_events_status
    on public.integration_events(workspace_id, status);

drop trigger if exists trg_nc_events_updated_at on public.integration_events;
create trigger trg_nc_events_updated_at
    before update on public.integration_events
    for each row execute function public.nexusconnect_set_updated_at();

-- ============================================================================
-- 6. INTEGRATION JOBS (Durable background job queue with retries & dead-letter)
-- ============================================================================
create table if not exists public.integration_jobs (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    connection_id uuid references public.integration_connections(id) on delete set null,
    resource_id uuid references public.integration_resources(id) on delete set null,
    event_id uuid references public.integration_events(id) on delete set null,
    job_type text not null, -- 'outbound_webhook' | 'crm_sync' | 'automation_dispatch' | 'health_check'
    payload jsonb not null default '{}'::jsonb,
    status text not null default 'pending' check (status in (
        'pending',
        'processing',
        'completed',
        'failed',
        'dead_letter',
        'cancelled'
    )),
    attempts integer not null default 0,
    max_attempts integer not null default 5,
    run_at timestamptz not null default now(),
    locked_at timestamptz,
    completed_at timestamptz,
    last_error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_nc_jobs_queue_poll
    on public.integration_jobs(status, run_at)
    where status in ('pending', 'failed');
create index if not exists idx_nc_jobs_workspace_created
    on public.integration_jobs(workspace_id, created_at desc);

drop trigger if exists trg_nc_jobs_updated_at on public.integration_jobs;
create trigger trg_nc_jobs_updated_at
    before update on public.integration_jobs
    for each row execute function public.nexusconnect_set_updated_at();

-- ============================================================================
-- 7. INTEGRATION DELIVERY LOGS (Inbound/Outbound HTTP & adapter audit trail)
-- ============================================================================
create table if not exists public.integration_delivery_logs (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    connection_id uuid references public.integration_connections(id) on delete set null,
    job_id uuid references public.integration_jobs(id) on delete set null,
    event_id uuid references public.integration_events(id) on delete set null,
    direction text not null check (direction in ('inbound', 'outbound')),
    target_url text,
    http_method text,
    http_status integer,
    request_headers_sanitized jsonb not null default '{}'::jsonb,
    response_excerpt text,
    latency_ms integer,
    status text not null check (status in ('success', 'failed', 'blocked_ssrf')),
    error_message text,
    created_at timestamptz not null default now()
);

create index if not exists idx_nc_delivery_logs_workspace_created
    on public.integration_delivery_logs(workspace_id, created_at desc);
create index if not exists idx_nc_delivery_logs_connection
    on public.integration_delivery_logs(connection_id, created_at desc);

-- ============================================================================
-- 8. ROW LEVEL SECURITY (Strict Multi-Tenant Workspace Isolation)
-- ============================================================================
alter table public.integration_connections enable row level security;
alter table public.integration_resources enable row level security;
alter table public.integration_credentials enable row level security;
alter table public.integration_webhook_endpoints enable row level security;
alter table public.integration_events enable row level security;
alter table public.integration_jobs enable row level security;
alter table public.integration_delivery_logs enable row level security;

-- Connections: members can read; owner/admin/marketing can manage
drop policy if exists "Tenant read: integration_connections" on public.integration_connections;
create policy "Tenant read: integration_connections"
    on public.integration_connections for select to authenticated
    using (public.is_workspace_member(workspace_id));

drop policy if exists "Tenant admin write: integration_connections" on public.integration_connections;
create policy "Tenant admin write: integration_connections"
    on public.integration_connections for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'marketing']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'marketing']));

-- Resources: members can read; owner/admin/marketing can manage
drop policy if exists "Tenant read: integration_resources" on public.integration_resources;
create policy "Tenant read: integration_resources"
    on public.integration_resources for select to authenticated
    using (public.is_workspace_member(workspace_id));

drop policy if exists "Tenant admin write: integration_resources" on public.integration_resources;
create policy "Tenant admin write: integration_resources"
    on public.integration_resources for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'marketing']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'marketing']));

-- Credentials: STRICT owner/admin only (never expose encrypted blobs to general members)
drop policy if exists "Tenant admin only: integration_credentials" on public.integration_credentials;
create policy "Tenant admin only: integration_credentials"
    on public.integration_credentials for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- Webhook endpoints: owner/admin only
drop policy if exists "Tenant admin only: integration_webhook_endpoints" on public.integration_webhook_endpoints;
create policy "Tenant admin only: integration_webhook_endpoints"
    on public.integration_webhook_endpoints for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- Events: members can read; owner/admin can write/manage
drop policy if exists "Tenant read: integration_events" on public.integration_events;
create policy "Tenant read: integration_events"
    on public.integration_events for select to authenticated
    using (public.is_workspace_member(workspace_id));

drop policy if exists "Tenant admin write: integration_events" on public.integration_events;
create policy "Tenant admin write: integration_events"
    on public.integration_events for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- Jobs: members can read; owner/admin can manage
drop policy if exists "Tenant read: integration_jobs" on public.integration_jobs;
create policy "Tenant read: integration_jobs"
    on public.integration_jobs for select to authenticated
    using (public.is_workspace_member(workspace_id));

drop policy if exists "Tenant admin write: integration_jobs" on public.integration_jobs;
create policy "Tenant admin write: integration_jobs"
    on public.integration_jobs for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- Delivery logs: members can read; owner/admin can insert
drop policy if exists "Tenant read: integration_delivery_logs" on public.integration_delivery_logs;
create policy "Tenant read: integration_delivery_logs"
    on public.integration_delivery_logs for select to authenticated
    using (public.is_workspace_member(workspace_id));

drop policy if exists "Tenant admin write: integration_delivery_logs" on public.integration_delivery_logs;
create policy "Tenant admin write: integration_delivery_logs"
    on public.integration_delivery_logs for insert to authenticated
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));

commit;
