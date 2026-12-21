-- Only server actions and the verified Meta callback can access chat data.
create table public.az_chat_settings (
 workspace_id uuid primary key references public.workspaces on delete cascade,
 instructions text not null default '',
 rules jsonb not null default '[]',
 automatic boolean not null default false
);
create table public.az_chat_threads (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces on delete cascade,
 channel text not null check(channel in ('Portal','WhatsApp','Messenger','Instagram')),
 peer text not null,
 name text not null,
 contact_id uuid references public.contacts on delete set null,
 owner_id uuid references auth.users on delete set null,
 status text not null default 'open' check(status in ('open','waiting','resolved')),
 priority boolean not null default false,
 human boolean not null default false,
 updated_at timestamptz not null default now(),
 last_inbound timestamptz not null default now(),
 preview text not null default '',
 unique(workspace_id,channel,peer),
 unique(workspace_id,id)
);
create index az_chat_recent on public.az_chat_threads(workspace_id,updated_at desc);
create table public.az_chat_messages (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 thread_id uuid not null,
 kind text not null check(kind in ('customer','agent','note','assistant')),
 body text not null check(length(body) between 1 and 6000),
 event_key text,
 author_id uuid references auth.users on delete set null,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,thread_id) references public.az_chat_threads(workspace_id,id) on delete cascade,
 unique(thread_id,event_key)
);
create index az_chat_history on public.az_chat_messages(thread_id,created_at desc);
alter table public.az_chat_threads enable row level security;
alter table public.az_chat_messages enable row level security;
alter table public.az_chat_settings enable row level security;
revoke all on public.az_chat_threads,public.az_chat_messages,public.az_chat_settings from anon,authenticated;
grant all on public.az_chat_threads,public.az_chat_messages,public.az_chat_settings to service_role;

create function public.az_chat_touch() returns trigger language plpgsql set search_path = public as $$
begin
 if new.kind <> 'note' then
   update az_chat_threads set preview = left(new.body,180), updated_at = new.created_at,
    last_inbound = case when new.kind='customer' then new.created_at else last_inbound end,
    status = case when new.kind='customer' then 'open' else 'waiting' end
   where id=new.thread_id and workspace_id=new.workspace_id and updated_at <= new.created_at;
 end if;
 return new;
end $$;
create trigger az_chat_message_added after insert on public.az_chat_messages
for each row execute function public.az_chat_touch();

-- Carry over only messages already visible to the customer.
insert into public.az_chat_threads(workspace_id,channel,peer,name,contact_id,updated_at,last_inbound,preview)
select distinct on (a.workspace_id,a.contact_id) a.workspace_id,'Portal',a.contact_id::text,
 concat_ws(' ',c.first_name,c.last_name),c.id,a.created_at,a.created_at,left(a.description,180)
from public.activities a join public.contacts c on c.workspace_id=a.workspace_id and c.id=a.contact_id
where a.type='portal_message' and a.is_customer_visible and length(trim(a.description))>0
order by a.workspace_id,a.contact_id,a.created_at desc;
insert into public.az_chat_messages(workspace_id,thread_id,kind,body,created_at,event_key)
select a.workspace_id,t.id,'customer',left(a.description,6000),a.created_at,a.id::text
from public.activities a join public.az_chat_threads t on t.workspace_id=a.workspace_id and t.contact_id=a.contact_id and t.channel='Portal'
where a.type='portal_message' and a.is_customer_visible and length(trim(a.description))>0;
