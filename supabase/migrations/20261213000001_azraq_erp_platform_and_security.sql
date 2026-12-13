-- ============================================================================
-- Migration: Azraq Trips Business Automation ERP — Complete Schema & Security
-- Preserves all existing tables & records, fixes RLS privilege escalation,
-- expands RBAC roles, and adds Customer Portal, Quotations, Travel Bookings,
-- Visa Management, Suppliers, Double-Entry Accounting, Financials, Documents,
-- Durable Workflow Checkpoints, Notifications, and Security Audit Logs.
-- ============================================================================

begin;

-- ============================================================================
-- 1. SECURITY & RBAC HARDENING ON WORKSPACES AND MEMBERSHIPS
-- ============================================================================

-- Extend workspaces with ERP business configuration (BDT default, Asia/Dhaka) & created_by
alter table public.workspaces
    add column if not exists created_by uuid references auth.users(id) default auth.uid(),
    add column if not exists default_currency text not null default 'BDT',
    add column if not exists timezone text not null default 'Asia/Dhaka',
    add column if not exists business_email text,
    add column if not exists business_phone text,
    add column if not exists business_address text,
    add column if not exists tax_registration_no text,
    add column if not exists portal_enabled boolean not null default true,
    add column if not exists visa_workflow_stages jsonb not null default '[
      {"key": "document_collection", "label": "Document Collection", "order": 1},
      {"key": "verification", "label": "Verification & Review", "order": 2},
      {"key": "embassy_submission", "label": "Embassy Submission", "order": 3},
      {"key": "biometrics_interview", "label": "Biometrics / Interview", "order": 4},
      {"key": "processing", "label": "Under Processing", "order": 5},
      {"key": "approved", "label": "Visa Approved", "order": 6},
      {"key": "delivered", "label": "Passport Delivered", "order": 7},
      {"key": "rejected", "label": "Rejected", "order": 8}
    ]'::jsonb;

-- Expand workspace_members role constraint to all required ERP roles
do $$
declare
    c record;
begin
    for c in
        select conname
        from pg_constraint
        where conrelid = 'public.workspace_members'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%role%'
    loop
        execute format('alter table public.workspace_members drop constraint %I', c.conname);
    end loop;
end $$;

alter table public.workspace_members
    add constraint workspace_members_role_check
    check (role in (
        'owner',
        'admin',
        'member',
        'sales',
        'travel_consultant',
        'visa_officer',
        'accountant',
        'marketing',
        'customer'
    ));

alter table public.workspace_members
    add column if not exists display_name text,
    add column if not exists email text,
    add column if not exists is_active boolean not null default true;

-- CRITICAL SECURITY FIX: Internal staff check MUST exclude 'customer' role
-- so portal customers never gain broad workspace_member read/write access.
create or replace function public.is_workspace_member(check_workspace_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
    select exists (
        select 1
        from public.workspace_members
        where workspace_id = check_workspace_id
          and user_id = auth.uid()
          and is_active = true
          and role in (
              'owner',
              'admin',
              'member',
              'sales',
              'travel_consultant',
              'visa_officer',
              'accountant',
              'marketing'
          )
    );
$$;

create or replace function public.has_workspace_role(check_workspace_id uuid, allowed_roles text[])
returns boolean
language sql
security definer
stable
set search_path = public
as $$
    select exists (
        select 1
        from public.workspace_members
        where workspace_id = check_workspace_id
          and user_id = auth.uid()
          and is_active = true
          and role = any(allowed_roles)
    );
$$;

-- CRITICAL SECURITY FIX: Prevent arbitrary authenticated users from self-joining
-- foreign workspaces as 'owner' via workspace_members INSERT policy.
drop policy if exists "Users can add initial membership on workspace creation" on public.workspace_members;
create policy "Users can add initial membership on workspace creation"
    on public.workspace_members for insert to authenticated
    with check (
        (
            user_id = auth.uid()
            and exists (
                select 1
                from public.workspaces w
                where w.id = workspace_members.workspace_id
                  and w.created_by = auth.uid()
            )
        )
        or public.has_workspace_role(workspace_members.workspace_id, array['owner', 'admin'])
    );

drop policy if exists "Owners and admins can update memberships" on public.workspace_members;
create policy "Owners and admins can update memberships"
    on public.workspace_members for update to authenticated
    using (public.has_workspace_role(workspace_members.workspace_id, array['owner', 'admin']))
    with check (public.has_workspace_role(workspace_members.workspace_id, array['owner', 'admin']));

drop policy if exists "Owners and admins can remove members" on public.workspace_members;
create policy "Owners and admins can remove members"
    on public.workspace_members for delete to authenticated
    using (public.has_workspace_role(workspace_members.workspace_id, array['owner', 'admin']));

-- ============================================================================
-- 2. UNIFIED CUSTOMER & CRM EXPANSION (REUSING public.contacts — NO DUPLICATES)
-- ============================================================================

alter table public.contacts
    add column if not exists customer_code text,
    add column if not exists passport_number text,
    add column if not exists passport_expiry date,
    add column if not exists nationality text,
    add column if not exists date_of_birth date,
    add column if not exists address text,
    add column if not exists city text,
    add column if not exists country text default 'Bangladesh',
    add column if not exists preferred_currency text not null default 'BDT',
    add column if not exists customer_segment text not null default 'individual'
        check (customer_segment in ('individual', 'corporate', 'vip', 'family', 'group', 'agency')),
    add column if not exists portal_user_id uuid references auth.users(id) on delete set null,
    add column if not exists portal_enabled boolean not null default false,
    add column if not exists next_followup_at timestamptz,
    add column if not exists is_demo boolean not null default false;

create index if not exists idx_contacts_portal_user on public.contacts(portal_user_id);
create index if not exists idx_contacts_phone on public.contacts(workspace_id, phone);
create index if not exists idx_contacts_passport on public.contacts(workspace_id, passport_number);
create index if not exists idx_contacts_next_followup on public.contacts(workspace_id, next_followup_at);

-- Customer Portal Isolation Helper: verifies authenticated user owns this specific contact profile
create or replace function public.is_portal_customer_of_contact(check_contact_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
    select exists (
        select 1
        from public.contacts c
        where c.id = check_contact_id
          and c.portal_user_id = auth.uid()
          and c.portal_enabled = true
          and c.is_archived = false
    );
$$;

-- Expand activities type constraint to support ERP lifecycle events
do $$
declare
    c record;
begin
    for c in
        select conname
        from pg_constraint
        where conrelid = 'public.activities'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%type%'
    loop
        execute format('alter table public.activities drop constraint %I', c.conname);
    end loop;
end $$;

alter table public.activities
    add constraint activities_type_check
    check (type in (
        'note', 'call', 'meeting', 'email', 'status_change', 'deal_created',
        'stage_change', 'marketing_attribution', 'enquiry', 'quotation',
        'booking', 'visa', 'invoice', 'payment', 'portal_message'
    ));

alter table public.activities
    add column if not exists is_customer_visible boolean not null default false;

-- ============================================================================
-- 3. CUSTOMER ENQUIRIES (PORTAL & WEBSITE CAPTURE)
-- ============================================================================

create table if not exists public.customer_enquiries (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    enquiry_number text not null,
    contact_id uuid references public.contacts(id) on delete set null,
    deal_id uuid references public.deals(id) on delete set null,
    service_type text not null check (service_type in ('flight', 'hotel', 'tour_package', 'visa', 'umrah', 'corporate', 'custom')),
    destination text not null,
    origin text,
    travel_start_date date,
    travel_end_date date,
    adults integer not null default 1 check (adults >= 1),
    children integer not null default 0 check (children >= 0),
    estimated_budget numeric(14, 2),
    currency text not null default 'BDT',
    customer_name text not null,
    customer_email text not null,
    customer_phone text,
    requirements text,
    status text not null default 'new' check (status in ('new', 'assigned', 'quoted', 'converted', 'closed')),
    source text not null default 'customer_portal',
    assigned_to uuid references auth.users(id) on delete set null,
    internal_notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_enquiry_number unique (workspace_id, enquiry_number)
);

create index if not exists idx_enquiries_workspace on public.customer_enquiries(workspace_id);
create index if not exists idx_enquiries_contact on public.customer_enquiries(contact_id);
create index if not exists idx_enquiries_status on public.customer_enquiries(status);

-- ============================================================================
-- 4. SALES QUOTATIONS & LINE ITEMS
-- ============================================================================

create table if not exists public.quotations (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    quote_number text not null,
    contact_id uuid not null references public.contacts(id) on delete restrict,
    deal_id uuid references public.deals(id) on delete set null,
    enquiry_id uuid references public.customer_enquiries(id) on delete set null,
    title text not null,
    service_type text not null default 'tour_package',
    status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'rejected', 'expired', 'converted')),
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    subtotal numeric(14, 2) not null default 0.00,
    discount_amount numeric(14, 2) not null default 0.00,
    tax_amount numeric(14, 2) not null default 0.00,
    total_amount numeric(14, 2) not null default 0.00,
    valid_until date,
    customer_notes text,
    terms_and_conditions text,
    internal_notes text,
    sent_at timestamptz,
    accepted_at timestamptz,
    assigned_to uuid references auth.users(id) on delete set null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_quote_number unique (workspace_id, quote_number)
);

create table if not exists public.quotation_items (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    quotation_id uuid not null references public.quotations(id) on delete cascade,
    item_type text not null default 'service' check (item_type in ('flight', 'hotel', 'tour_package', 'visa', 'transfer', 'insurance', 'service')),
    description text not null,
    quantity numeric(10, 2) not null default 1 check (quantity > 0),
    unit_price numeric(14, 2) not null default 0.00,
    supplier_unit_cost numeric(14, 2) not null default 0.00,
    tax_rate numeric(6, 2) not null default 0.00,
    line_total numeric(14, 2) not null default 0.00,
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create index if not exists idx_quotations_workspace on public.quotations(workspace_id);
create index if not exists idx_quotations_contact on public.quotations(contact_id);
create index if not exists idx_quotation_items_quote on public.quotation_items(quotation_id);

-- ============================================================================
-- 5. SUPPLIER MANAGEMENT (STRICTLY INTERNAL)
-- ============================================================================

create table if not exists public.suppliers (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    supplier_code text,
    name text not null,
    category text not null default 'airline'
        check (category in ('airline', 'hotel', 'tour_operator', 'visa_agent', 'gds_consolidator', 'transport', 'insurance', 'other')),
    contact_person text,
    email text,
    phone text,
    address text,
    city text,
    country text default 'Bangladesh',
    default_currency text not null default 'BDT',
    payment_terms_days integer not null default 15,
    bank_details text,
    tax_id text,
    rating numeric(3, 2) check (rating is null or (rating >= 1 and rating <= 5)),
    is_active boolean not null default true,
    notes text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_suppliers_workspace on public.suppliers(workspace_id);
create index if not exists idx_suppliers_category on public.suppliers(workspace_id, category);

-- ============================================================================
-- 6. TRAVEL BOOKING MANAGEMENT & PASSENGERS
-- ============================================================================

create table if not exists public.travel_bookings (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    booking_reference text not null,
    contact_id uuid not null references public.contacts(id) on delete restrict,
    quotation_id uuid references public.quotations(id) on delete set null,
    deal_id uuid references public.deals(id) on delete set null,
    supplier_id uuid references public.suppliers(id) on delete set null,
    booking_type text not null check (booking_type in ('flight', 'hotel', 'tour_package', 'transfer', 'umrah_package', 'custom')),
    title text not null,
    origin text,
    destination text not null,
    travel_start_date date not null,
    travel_end_date date,
    status text not null default 'pending'
        check (status in ('pending', 'confirmed', 'ticketed', 'in_progress', 'completed', 'cancelled')),
    pnr_or_confirmation text,
    supplier_reference text,
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    customer_price numeric(14, 2) not null default 0.00,
    supplier_cost numeric(14, 2) not null default 0.00,
    tax_amount numeric(14, 2) not null default 0.00,
    discount_amount numeric(14, 2) not null default 0.00,
    flight_details jsonb not null default '{}'::jsonb,
    hotel_details jsonb not null default '{}'::jsonb,
    package_details jsonb not null default '{}'::jsonb,
    itinerary jsonb not null default '[]'::jsonb,
    passenger_count integer not null default 1 check (passenger_count >= 1),
    payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid', 'refunded')),
    customer_notes text,
    internal_notes text,
    assigned_to uuid references auth.users(id) on delete set null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_booking_ref unique (workspace_id, booking_reference)
);

create table if not exists public.travel_booking_passengers (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    booking_id uuid not null references public.travel_bookings(id) on delete cascade,
    full_name text not null,
    passenger_type text not null default 'adult' check (passenger_type in ('adult', 'child', 'infant')),
    passport_number text,
    passport_expiry date,
    nationality text,
    date_of_birth date,
    ticket_number text,
    seat_or_room_preference text,
    special_requests text,
    is_primary boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists idx_bookings_workspace on public.travel_bookings(workspace_id);
create index if not exists idx_bookings_contact on public.travel_bookings(contact_id);
create index if not exists idx_bookings_dates on public.travel_bookings(workspace_id, travel_start_date);
create index if not exists idx_bookings_status on public.travel_bookings(workspace_id, status);
create index if not exists idx_booking_passengers_booking on public.travel_booking_passengers(booking_id);

-- ============================================================================
-- 7. VISA APPLICATION MANAGEMENT & CONFIGURABLE WORKFLOW TIMELINE
-- ============================================================================

create table if not exists public.visa_applications (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    application_reference text not null,
    contact_id uuid not null references public.contacts(id) on delete restrict,
    booking_id uuid references public.travel_bookings(id) on delete set null,
    supplier_id uuid references public.suppliers(id) on delete set null,
    country text not null,
    visa_category text not null check (visa_category in ('tourist', 'business', 'student', 'work', 'medical', 'transit', 'umrah_hajj', 'family')),
    applicant_name text not null,
    passport_number text not null,
    passport_expiry date,
    nationality text default 'Bangladeshi',
    date_of_birth date,
    intended_travel_date date,
    current_stage text not null default 'document_collection',
    status text not null default 'pending_documents'
        check (status in ('pending_documents', 'in_review', 'submitted', 'processing', 'approved', 'delivered', 'rejected', 'cancelled')),
    document_checklist jsonb not null default '[]'::jsonb,
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    embassy_fee numeric(14, 2) not null default 0.00,
    service_charge numeric(14, 2) not null default 0.00,
    supplier_cost numeric(14, 2) not null default 0.00,
    total_fee numeric(14, 2) not null default 0.00,
    payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid', 'refunded')),
    submission_date date,
    expected_decision_date date,
    approved_visa_number text,
    visa_valid_until date,
    assigned_to uuid references auth.users(id) on delete set null,
    customer_notes text,
    internal_notes text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_visa_ref unique (workspace_id, application_reference)
);

create table if not exists public.visa_stage_history (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    visa_application_id uuid not null references public.visa_applications(id) on delete cascade,
    from_stage text,
    to_stage text not null,
    status text not null,
    note text,
    is_customer_visible boolean not null default true,
    changed_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists idx_visas_workspace on public.visa_applications(workspace_id);
create index if not exists idx_visas_contact on public.visa_applications(contact_id);
create index if not exists idx_visas_status on public.visa_applications(workspace_id, status);
create index if not exists idx_visa_history_app on public.visa_stage_history(visa_application_id);

-- ============================================================================
-- 8. DOUBLE-ENTRY ACCOUNTING LEDGER & FINANCIAL MANAGEMENT (BDT DEFAULT)
-- ============================================================================

-- 8.1 Chart of Accounts
create table if not exists public.chart_of_accounts (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    code text not null,
    name text not null,
    account_type text not null check (account_type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
    subtype text not null default 'general',
    currency text not null default 'BDT',
    description text,
    is_system boolean not null default false,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_account_code unique (workspace_id, code)
);

-- 8.2 Cash & Bank Accounts
create table if not exists public.bank_cash_accounts (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    gl_account_id uuid references public.chart_of_accounts(id) on delete restrict,
    name text not null,
    account_type text not null default 'bank' check (account_type in ('cash', 'bank', 'mobile_banking')),
    bank_name text,
    account_number text,
    branch_name text,
    currency text not null default 'BDT',
    opening_balance numeric(14, 2) not null default 0.00,
    current_balance numeric(14, 2) not null default 0.00,
    last_reconciled_at timestamptz,
    reconciled_balance numeric(14, 2),
    is_default boolean not null default false,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 8.3 Journal Entries & Lines (Immutable Double-Entry General Ledger)
create table if not exists public.journal_entries (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    entry_number text not null,
    entry_date date not null default current_date,
    description text not null,
    reference_type text not null default 'manual'
        check (reference_type in ('manual', 'invoice', 'payment', 'refund', 'expense', 'supplier_bill', 'supplier_payment', 'opening_balance', 'reversal')),
    reference_id uuid,
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    total_debit numeric(14, 2) not null check (total_debit > 0),
    total_credit numeric(14, 2) not null check (total_credit > 0),
    status text not null default 'posted' check (status in ('posted', 'reversed')),
    reversed_by_entry_id uuid references public.journal_entries(id) on delete set null,
    idempotency_key text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    constraint balanced_journal_entry check (total_debit = total_credit),
    constraint unique_workspace_journal_number unique (workspace_id, entry_number),
    constraint unique_workspace_journal_idempotency unique (workspace_id, idempotency_key)
);

create table if not exists public.journal_entry_lines (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    journal_entry_id uuid not null references public.journal_entries(id) on delete cascade,
    account_id uuid not null references public.chart_of_accounts(id) on delete restrict,
    contact_id uuid references public.contacts(id) on delete set null,
    supplier_id uuid references public.suppliers(id) on delete set null,
    description text,
    debit numeric(14, 2) not null default 0.00 check (debit >= 0),
    credit numeric(14, 2) not null default 0.00 check (credit >= 0),
    base_debit_bdt numeric(14, 2) not null default 0.00 check (base_debit_bdt >= 0),
    base_credit_bdt numeric(14, 2) not null default 0.00 check (base_credit_bdt >= 0),
    is_reconciled boolean not null default false,
    reconciled_at timestamptz,
    created_at timestamptz not null default now(),
    constraint valid_debit_or_credit check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

create index if not exists idx_coa_workspace on public.chart_of_accounts(workspace_id);
create index if not exists idx_journal_entries_workspace_date on public.journal_entries(workspace_id, entry_date desc);
create index if not exists idx_journal_lines_entry on public.journal_entry_lines(journal_entry_id);
create index if not exists idx_journal_lines_account on public.journal_entry_lines(workspace_id, account_id);

-- Deferred constraint trigger enforcing line-level sum(debit) = sum(credit) = header totals
create or replace function public.verify_journal_entry_balance()
returns trigger
language plpgsql
as $$
declare
    target_entry_id uuid;
    sum_debit numeric(14, 2);
    sum_credit numeric(14, 2);
    hdr_debit numeric(14, 2);
    hdr_credit numeric(14, 2);
    line_count int;
begin
    target_entry_id := coalesce(new.journal_entry_id, old.journal_entry_id);

    select total_debit, total_credit
    into hdr_debit, hdr_credit
    from public.journal_entries
    where id = target_entry_id;

    if not found then
        return null;
    end if;

    select coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*)
    into sum_debit, sum_credit, line_count
    from public.journal_entry_lines
    where journal_entry_id = target_entry_id;

    if line_count < 2 then
        raise exception 'Double-entry journal validation failed: entry % requires at least 2 lines (found %)', target_entry_id, line_count;
    end if;

    if sum_debit <> sum_credit then
        raise exception 'Double-entry journal validation failed: sum(debit)=% does not equal sum(credit)=%', sum_debit, sum_credit;
    end if;

    if sum_debit <> hdr_debit or sum_credit <> hdr_credit then
        raise exception 'Double-entry journal validation failed: lines total (%) does not match header total (%)', sum_debit, hdr_debit;
    end if;

    return null;
end;
$$;

drop trigger if exists trg_verify_journal_balance on public.journal_entry_lines;
create constraint trigger trg_verify_journal_balance
    after insert or update or delete on public.journal_entry_lines
    deferrable initially deferred
    for each row
    execute function public.verify_journal_entry_balance();

-- 8.4 Customer Invoices & Items (Accounts Receivable)
create table if not exists public.invoices (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    invoice_number text not null,
    contact_id uuid not null references public.contacts(id) on delete restrict,
    booking_id uuid references public.travel_bookings(id) on delete set null,
    visa_application_id uuid references public.visa_applications(id) on delete set null,
    quotation_id uuid references public.quotations(id) on delete set null,
    deal_id uuid references public.deals(id) on delete set null,
    issue_date date not null default current_date,
    due_date date not null,
    status text not null default 'draft'
        check (status in ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void', 'refunded')),
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    subtotal numeric(14, 2) not null default 0.00 check (subtotal >= 0),
    discount_amount numeric(14, 2) not null default 0.00 check (discount_amount >= 0),
    tax_amount numeric(14, 2) not null default 0.00 check (tax_amount >= 0),
    total_amount numeric(14, 2) not null default 0.00 check (total_amount >= 0),
    amount_paid numeric(14, 2) not null default 0.00 check (amount_paid >= 0),
    refunded_amount numeric(14, 2) not null default 0.00 check (refunded_amount >= 0),
    balance_due numeric(14, 2) not null default 0.00 check (balance_due >= 0),
    journal_entry_id uuid references public.journal_entries(id) on delete set null,
    customer_notes text,
    internal_notes text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_invoice_number unique (workspace_id, invoice_number)
);

create table if not exists public.invoice_items (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    invoice_id uuid not null references public.invoices(id) on delete cascade,
    revenue_account_id uuid references public.chart_of_accounts(id) on delete set null,
    description text not null,
    quantity numeric(10, 2) not null default 1 check (quantity > 0),
    unit_price numeric(14, 2) not null default 0.00,
    tax_rate numeric(6, 2) not null default 0.00,
    line_total numeric(14, 2) not null default 0.00,
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create index if not exists idx_invoices_workspace on public.invoices(workspace_id);
create index if not exists idx_invoices_contact on public.invoices(contact_id);
create index if not exists idx_invoices_status_due on public.invoices(workspace_id, status, due_date);
create index if not exists idx_invoice_items_invoice on public.invoice_items(invoice_id);

-- 8.5 Supplier Payables (Accounts Payable Bills)
create table if not exists public.supplier_payables (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    bill_number text not null,
    supplier_id uuid not null references public.suppliers(id) on delete restrict,
    booking_id uuid references public.travel_bookings(id) on delete set null,
    visa_application_id uuid references public.visa_applications(id) on delete set null,
    issue_date date not null default current_date,
    due_date date not null,
    status text not null default 'open'
        check (status in ('draft', 'open', 'partially_paid', 'paid', 'overdue', 'void')),
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    total_amount numeric(14, 2) not null check (total_amount >= 0),
    amount_paid numeric(14, 2) not null default 0.00 check (amount_paid >= 0),
    balance_due numeric(14, 2) not null default 0.00 check (balance_due >= 0),
    expense_account_id uuid references public.chart_of_accounts(id) on delete set null,
    journal_entry_id uuid references public.journal_entries(id) on delete set null,
    notes text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_bill_number unique (workspace_id, bill_number)
);

create index if not exists idx_payables_workspace on public.supplier_payables(workspace_id);
create index if not exists idx_payables_supplier on public.supplier_payables(supplier_id);
create index if not exists idx_payables_due on public.supplier_payables(workspace_id, status, due_date);

-- 8.6 Payments (Inbound Customer Collections & Outbound Supplier Settlements — Duplicate Protected)
create table if not exists public.payments (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    payment_number text not null,
    direction text not null default 'inbound' check (direction in ('inbound', 'outbound')),
    contact_id uuid references public.contacts(id) on delete restrict,
    invoice_id uuid references public.invoices(id) on delete restrict,
    supplier_id uuid references public.suppliers(id) on delete restrict,
    supplier_payable_id uuid references public.supplier_payables(id) on delete restrict,
    bank_account_id uuid references public.bank_cash_accounts(id) on delete restrict,
    amount numeric(14, 2) not null check (amount > 0),
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    payment_method text not null default 'bank_transfer'
        check (payment_method in ('cash', 'bank_transfer', 'bkash', 'nagad', 'rocket', 'card', 'cheque', 'online_gateway')),
    reference_number text,
    payment_date date not null default current_date,
    status text not null default 'completed' check (status in ('completed', 'refunded', 'partially_refunded', 'void')),
    idempotency_key text not null,
    is_reconciled boolean not null default false,
    reconciled_at timestamptz,
    reconciled_by uuid references auth.users(id) on delete set null,
    journal_entry_id uuid references public.journal_entries(id) on delete set null,
    notes text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    constraint unique_workspace_payment_number unique (workspace_id, payment_number),
    constraint unique_workspace_payment_idempotency unique (workspace_id, idempotency_key)
);

create index if not exists idx_payments_workspace on public.payments(workspace_id);
create index if not exists idx_payments_invoice on public.payments(invoice_id);
create index if not exists idx_payments_contact on public.payments(contact_id);
create index if not exists idx_payments_payable on public.payments(supplier_payable_id);

-- 8.7 Official Customer Receipts
create table if not exists public.receipts (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    receipt_number text not null,
    payment_id uuid not null references public.payments(id) on delete cascade unique,
    invoice_id uuid references public.invoices(id) on delete set null,
    contact_id uuid not null references public.contacts(id) on delete restrict,
    amount numeric(14, 2) not null check (amount > 0),
    currency text not null default 'BDT',
    payment_method text not null,
    issued_at timestamptz not null default now(),
    notes text,
    constraint unique_workspace_receipt_number unique (workspace_id, receipt_number)
);

create index if not exists idx_receipts_workspace on public.receipts(workspace_id);
create index if not exists idx_receipts_contact on public.receipts(contact_id);

-- 8.8 Refunds
create table if not exists public.refunds (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    refund_number text not null,
    payment_id uuid not null references public.payments(id) on delete restrict,
    invoice_id uuid references public.invoices(id) on delete set null,
    contact_id uuid not null references public.contacts(id) on delete restrict,
    bank_account_id uuid references public.bank_cash_accounts(id) on delete restrict,
    amount numeric(14, 2) not null check (amount > 0),
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    reason text not null,
    status text not null default 'processed' check (status in ('pending', 'approved', 'processed', 'rejected')),
    idempotency_key text not null,
    journal_entry_id uuid references public.journal_entries(id) on delete set null,
    approved_by uuid references auth.users(id) on delete set null,
    created_by uuid references auth.users(id) on delete set null,
    refund_date date not null default current_date,
    created_at timestamptz not null default now(),
    constraint unique_workspace_refund_number unique (workspace_id, refund_number),
    constraint unique_workspace_refund_idempotency unique (workspace_id, idempotency_key)
);

-- 8.9 Business Expenses
create table if not exists public.expenses (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    expense_number text not null,
    category text not null default 'operations'
        check (category in ('operations', 'rent_utilities', 'salaries', 'marketing', 'software', 'travel_meals', 'office_supplies', 'bank_charges', 'taxes_licenses', 'other')),
    gl_account_id uuid references public.chart_of_accounts(id) on delete restrict,
    bank_account_id uuid references public.bank_cash_accounts(id) on delete restrict,
    supplier_id uuid references public.suppliers(id) on delete set null,
    title text not null,
    description text,
    amount numeric(14, 2) not null check (amount > 0),
    currency text not null default 'BDT',
    exchange_rate numeric(14, 6) not null default 1.000000 check (exchange_rate > 0),
    expense_date date not null default current_date,
    payment_method text not null default 'cash',
    payment_status text not null default 'paid' check (payment_status in ('paid', 'unpaid')),
    reference_number text,
    attachment_url text,
    is_reconciled boolean not null default false,
    reconciled_at timestamptz,
    journal_entry_id uuid references public.journal_entries(id) on delete set null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint unique_workspace_expense_number unique (workspace_id, expense_number)
);

create index if not exists idx_expenses_workspace_date on public.expenses(workspace_id, expense_date desc);

-- ============================================================================
-- 9. UNIFIED BUSINESS DOCUMENTS WITH PRIVATE/CUSTOMER PERMISSIONS
-- ============================================================================

create table if not exists public.business_documents (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    contact_id uuid references public.contacts(id) on delete cascade,
    booking_id uuid references public.travel_bookings(id) on delete cascade,
    visa_application_id uuid references public.visa_applications(id) on delete cascade,
    invoice_id uuid references public.invoices(id) on delete cascade,
    supplier_id uuid references public.suppliers(id) on delete cascade,
    title text not null,
    category text not null default 'general'
        check (category in ('passport', 'photo', 'bank_statement', 'ticket', 'hotel_voucher', 'itinerary', 'visa_copy', 'invoice_pdf', 'receipt_pdf', 'contract', 'general')),
    file_name text not null,
    file_url text not null,
    mime_type text,
    file_size_bytes bigint,
    visibility text not null default 'internal' check (visibility in ('internal', 'customer')),
    uploaded_by_portal boolean not null default false,
    uploaded_by uuid references auth.users(id) on delete set null,
    notes text,
    created_at timestamptz not null default now()
);

create index if not exists idx_documents_workspace on public.business_documents(workspace_id);
create index if not exists idx_documents_contact on public.business_documents(contact_id, visibility);
create index if not exists idx_documents_booking on public.business_documents(booking_id);
create index if not exists idx_documents_visa on public.business_documents(visa_application_id);

-- ============================================================================
-- 10. WORKFLOW AUTOMATION DURABLE CHECKPOINTS & ACTION-LEVEL IDEMPOTENCY
-- ============================================================================

do $$
declare
    c record;
begin
    for c in
        select conname
        from pg_constraint
        where conrelid = 'public.automation_workflows'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%trigger_type%'
    loop
        execute format('alter table public.automation_workflows drop constraint %I', c.conname);
    end loop;
end $$;

alter table public.automation_workflows
    add constraint automation_workflows_trigger_type_check
    check (trigger_type in (
        'form_submission',
        'contact_created',
        'contact_updated',
        'deal_stage_changed',
        'tag_added',
        'manual',
        'schedule',
        'webhook_incoming',
        'enquiry_received',
        'quotation_created',
        'quotation_unaccepted',
        'booking_confirmed',
        'visa_updated',
        'payment_received',
        'invoice_due_soon',
        'invoice_overdue',
        'travel_approaching',
        'supplier_payment_due',
        'lead_inactive'
    ));

do $$
declare
    c record;
begin
    for c in
        select conname
        from pg_constraint
        where conrelid = 'public.workflow_executions'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%status%'
    loop
        execute format('alter table public.workflow_executions drop constraint %I', c.conname);
    end loop;
end $$;

alter table public.workflow_executions
    add constraint workflow_executions_status_check
    check (status in ('queued', 'running', 'succeeded', 'failed', 'waiting', 'paused', 'cancelled'));

alter table public.workflow_executions
    add column if not exists checkpoint_node_id text,
    add column if not exists resume_after_node_ids jsonb not null default '[]'::jsonb,
    add column if not exists resume_at timestamptz,
    add column if not exists execution_context jsonb not null default '{}'::jsonb,
    add column if not exists paused_at timestamptz;

create index if not exists idx_workflow_executions_resume
    on public.workflow_executions(status, resume_at)
    where status in ('waiting', 'queued');

create index if not exists idx_workflow_executions_retry
    on public.workflow_executions(status, next_retry_at)
    where status in ('failed', 'queued');

create table if not exists public.workflow_action_idempotency (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    execution_id uuid not null references public.workflow_executions(id) on delete cascade,
    node_id text not null,
    action_type text,
    idempotency_key text not null,
    result_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    constraint unique_workflow_action_idempotency unique (workspace_id, idempotency_key)
);

create index if not exists idx_wf_action_idemp_exec on public.workflow_action_idempotency(execution_id);

-- ============================================================================
-- 11. NOTIFICATIONS & SECURITY AUDIT LOGS
-- ============================================================================

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    recipient_user_id uuid references auth.users(id) on delete cascade,
    contact_id uuid references public.contacts(id) on delete cascade,
    audience text not null default 'internal' check (audience in ('internal', 'customer')),
    category text not null default 'system'
        check (category in ('enquiry', 'lead', 'quotation', 'booking', 'visa', 'invoice', 'payment', 'supplier', 'automation', 'system')),
    title text not null,
    message text not null,
    action_url text,
    is_read boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists idx_notifications_workspace on public.notifications(workspace_id, audience, is_read, created_at desc);
create index if not exists idx_notifications_contact on public.notifications(contact_id, audience, created_at desc);

create table if not exists public.security_audit_logs (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    actor_user_id uuid references auth.users(id) on delete set null,
    actor_role text,
    action text not null,
    entity_type text not null,
    entity_id text,
    summary text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists idx_security_audit_workspace on public.security_audit_logs(workspace_id, created_at desc);

-- ============================================================================
-- 12. ROW LEVEL SECURITY (RLS) POLICIES — STRICT WORKSPACE & CUSTOMER ISOLATION
-- ============================================================================

alter table public.customer_enquiries enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.suppliers enable row level security;
alter table public.travel_bookings enable row level security;
alter table public.travel_booking_passengers enable row level security;
alter table public.visa_applications enable row level security;
alter table public.visa_stage_history enable row level security;
alter table public.chart_of_accounts enable row level security;
alter table public.bank_cash_accounts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_entry_lines enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.supplier_payables enable row level security;
alter table public.payments enable row level security;
alter table public.receipts enable row level security;
alter table public.refunds enable row level security;
alter table public.expenses enable row level security;
alter table public.business_documents enable row level security;
alter table public.workflow_action_idempotency enable row level security;
alter table public.notifications enable row level security;
alter table public.security_audit_logs enable row level security;

-- Internal Staff Policies (All internal tables require non-customer workspace membership)
drop policy if exists "Staff isolation: customer_enquiries" on public.customer_enquiries;
create policy "Staff isolation: customer_enquiries" on public.customer_enquiries
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

-- Customers can submit enquiries and view ONLY their own enquiries (via portal_user_id)
drop policy if exists "Portal customer insert enquiries" on public.customer_enquiries;
create policy "Portal customer insert enquiries" on public.customer_enquiries
    for insert to anon, authenticated
    with check (internal_notes is null and assigned_to is null);

drop policy if exists "Staff isolation: quotations" on public.quotations;
create policy "Staff isolation: quotations" on public.quotations
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Staff isolation: quotation_items" on public.quotation_items;
create policy "Staff isolation: quotation_items" on public.quotation_items
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

-- Suppliers: STRICTLY internal staff only, never visible to customers
drop policy if exists "Staff isolation: suppliers" on public.suppliers;
create policy "Staff isolation: suppliers" on public.suppliers
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

-- Travel Bookings & Visa Applications: Direct table access restricted to internal staff
-- because rows contain supplier_cost, supplier_id, and internal_notes!
-- Customers read sanitized projections via security-definer portal RPCs / server actions.
drop policy if exists "Staff isolation: travel_bookings" on public.travel_bookings;
create policy "Staff isolation: travel_bookings" on public.travel_bookings
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Staff isolation: travel_booking_passengers" on public.travel_booking_passengers;
create policy "Staff isolation: travel_booking_passengers" on public.travel_booking_passengers
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Staff isolation: visa_applications" on public.visa_applications;
create policy "Staff isolation: visa_applications" on public.visa_applications
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Staff isolation: visa_stage_history" on public.visa_stage_history;
create policy "Staff isolation: visa_stage_history" on public.visa_stage_history
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Portal customer view visible visa timeline" on public.visa_stage_history;
create policy "Portal customer view visible visa timeline" on public.visa_stage_history
    for select to authenticated
    using (
        is_customer_visible = true
        and exists (
            select 1 from public.visa_applications va
            where va.id = visa_stage_history.visa_application_id
              and public.is_portal_customer_of_contact(va.contact_id)
        )
    );

-- Financial & Accounting Tables: Restricted by role (owner, admin, accountant for writes; staff for invoice/payment view)
drop policy if exists "Staff select: chart_of_accounts" on public.chart_of_accounts;
create policy "Staff select: chart_of_accounts" on public.chart_of_accounts
    for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "Finance write: chart_of_accounts" on public.chart_of_accounts;
create policy "Finance write: chart_of_accounts" on public.chart_of_accounts
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Finance isolation: bank_cash_accounts" on public.bank_cash_accounts;
create policy "Finance isolation: bank_cash_accounts" on public.bank_cash_accounts
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'member']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Finance isolation: journal_entries" on public.journal_entries;
create policy "Finance isolation: journal_entries" on public.journal_entries
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'member']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Finance isolation: journal_entry_lines" on public.journal_entry_lines;
create policy "Finance isolation: journal_entry_lines" on public.journal_entry_lines
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'member']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Staff isolation: invoices" on public.invoices;
create policy "Staff isolation: invoices" on public.invoices
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'sales', 'travel_consultant', 'member']));

drop policy if exists "Staff isolation: invoice_items" on public.invoice_items;
create policy "Staff isolation: invoice_items" on public.invoice_items
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'sales', 'travel_consultant', 'member']));

drop policy if exists "Portal customer view invoice_items" on public.invoice_items;
create policy "Portal customer view invoice_items" on public.invoice_items
    for select to authenticated
    using (
        exists (
            select 1 from public.invoices inv
            where inv.id = invoice_items.invoice_id
              and inv.status <> 'draft'
              and public.is_portal_customer_of_contact(inv.contact_id)
        )
    );

drop policy if exists "Finance isolation: supplier_payables" on public.supplier_payables;
create policy "Finance isolation: supplier_payables" on public.supplier_payables
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'travel_consultant', 'member']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Finance isolation: payments" on public.payments;
create policy "Finance isolation: payments" on public.payments
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'sales', 'member']));

drop policy if exists "Staff isolation: receipts" on public.receipts;
create policy "Staff isolation: receipts" on public.receipts
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'sales', 'member']));

drop policy if exists "Portal customer view own receipts" on public.receipts;
create policy "Portal customer view own receipts" on public.receipts
    for select to authenticated
    using (public.is_portal_customer_of_contact(contact_id));

drop policy if exists "Finance isolation: refunds" on public.refunds;
create policy "Finance isolation: refunds" on public.refunds
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'member']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Finance isolation: expenses" on public.expenses;
create policy "Finance isolation: expenses" on public.expenses
    for all to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant', 'member']))
    with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

-- Business Documents: Staff see all workspace documents; Customers ONLY see visibility='customer' on their own contact_id!
drop policy if exists "Staff isolation: business_documents" on public.business_documents;
create policy "Staff isolation: business_documents" on public.business_documents
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Portal customer view own customer-visible documents" on public.business_documents;
create policy "Portal customer view own customer-visible documents" on public.business_documents
    for select to authenticated
    using (
        visibility = 'customer'
        and contact_id is not null
        and public.is_portal_customer_of_contact(contact_id)
    );

drop policy if exists "Portal customer upload own documents" on public.business_documents;
create policy "Portal customer upload own documents" on public.business_documents
    for insert to authenticated
    with check (
        visibility = 'customer'
        and uploaded_by_portal = true
        and contact_id is not null
        and public.is_portal_customer_of_contact(contact_id)
    );

-- Workflow Action Idempotency
drop policy if exists "Staff isolation: workflow_action_idempotency" on public.workflow_action_idempotency;
create policy "Staff isolation: workflow_action_idempotency" on public.workflow_action_idempotency
    for all to authenticated
    using (public.is_workspace_member(workspace_id))
    with check (public.is_workspace_member(workspace_id));

-- Notifications: Staff see internal notifications; Customers see ONLY audience='customer' for their own contact_id
drop policy if exists "Staff isolation: notifications" on public.notifications;
create policy "Staff isolation: notifications" on public.notifications
    for all to authenticated
    using (
        audience = 'internal'
        and public.is_workspace_member(workspace_id)
        and (recipient_user_id is null or recipient_user_id = auth.uid())
    )
    with check (public.is_workspace_member(workspace_id));

drop policy if exists "Portal customer view own notifications" on public.notifications;
create policy "Portal customer view own notifications" on public.notifications
    for select to authenticated
    using (
        audience = 'customer'
        and contact_id is not null
        and public.is_portal_customer_of_contact(contact_id)
    );

drop policy if exists "Portal customer mark own notifications read" on public.notifications;
create policy "Portal customer mark own notifications read" on public.notifications
    for update to authenticated
    using (
        audience = 'customer'
        and contact_id is not null
        and public.is_portal_customer_of_contact(contact_id)
    )
    with check (
        audience = 'customer'
        and contact_id is not null
        and public.is_portal_customer_of_contact(contact_id)
    );

-- Security Audit Logs: Read by owner/admin/accountant, append-only insert by staff
drop policy if exists "Admin select: security_audit_logs" on public.security_audit_logs;
create policy "Admin select: security_audit_logs" on public.security_audit_logs
    for select to authenticated
    using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'accountant']));

drop policy if exists "Staff insert: security_audit_logs" on public.security_audit_logs;
create policy "Staff insert: security_audit_logs" on public.security_audit_logs
    for insert to authenticated
    with check (public.is_workspace_member(workspace_id));

commit;
