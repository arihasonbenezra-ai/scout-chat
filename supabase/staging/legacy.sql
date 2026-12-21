-- Only for a blank staging database. These three tables predate migration 0001.
-- Fail closed on existing tables. No production records are needed.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text, email text, created_at timestamptz not null default now()
);
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null, role text, resume_text text, jd_text text,
  resume_stage text, research_company text, research_stage text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null, created_at timestamptz not null default now()
);
create index messages_session_time on public.messages(conversation_id, created_at);
alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
create policy own_profile on public.profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy own_conversation on public.conversations for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_message on public.messages for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (
    select 1 from public.conversations c where c.id = messages.conversation_id and c.user_id = auth.uid()
  ));
revoke all on public.profiles, public.conversations, public.messages from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.conversations, public.messages to authenticated;
