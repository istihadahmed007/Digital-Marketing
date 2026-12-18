-- Internal records. Only authenticated, authorized server actions use service_role.
begin;
create table public.digi_records (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id),
 kind text not null check(kind in ('branches','employees','attendance','leave','commission','payroll','performance','groups','insurance','reissues','agents','requests')),
 subject text not null check(length(subject) between 1 and 120),
 event_date date not null,
 details jsonb not null check(jsonb_typeof(details)='object'),
 status text not null check(status in ('active','pending','approved','declined','closed')),
 actor uuid not null references auth.users(id),
 decided_by uuid references auth.users(id),
 decided_at timestamptz,
 created_at timestamptz not null default now()
);
create index digi_list on public.digi_records(workspace_id,kind,event_date desc);
create unique index digi_directory on public.digi_records(workspace_id,kind,lower(subject)) where kind in ('employees','branches','agents','insurance','reissues') and status='active';
create unique index digi_shift on public.digi_records(workspace_id,kind,subject,event_date) where kind in ('attendance','payroll','performance') and status<>'declined';
alter table public.digi_records enable row level security;
revoke all on public.digi_records from public,anon,authenticated;
grant select,insert,update on public.digi_records to service_role;
create unique index digi_sales_reference on public.digi_records(workspace_id,subject,lower(details->>'Sale reference')) where kind='commission' and status<>'declined';
create function public.digi_audit_change() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind='requests' and tg_op='INSERT' and
   (new.subject<>new.actor::text or not exists (select 1 from public.digi_records where workspace_id=new.workspace_id and kind='agents' and subject=new.subject and status='active'))
 then raise exception 'Inactive agent'; end if;
 insert into public.security_audit_logs(workspace_id,actor_user_id,action,entity_type,entity_id,summary)
 values (new.workspace_id,coalesce(new.decided_by,new.actor),'register.'||lower(tg_op),new.kind,new.id::text,new.kind||' · '||new.status);
 return new;
end $$;
create trigger digi_register_audit after insert or update on public.digi_records for each row execute function public.digi_audit_change();
commit;
