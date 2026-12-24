-- Private queue. All access goes through the existing authenticated admin API.
create table if not exists public.instagram_scheduled_posts (
  id uuid primary key,
  account_id text not null,
  username text not null,
  caption text not null check (length(caption) <= 2200),
  image_path text not null,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled','publishing','published','canceled','failed','needs_review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_id text,
  error text
);
create index if not exists instagram_scheduled_due
  on public.instagram_scheduled_posts (scheduled_at) where status = 'scheduled';
alter table public.instagram_scheduled_posts enable row level security;
revoke all on public.instagram_scheduled_posts from public, anon, authenticated;
grant select, insert, update, delete on public.instagram_scheduled_posts to service_role;

create or replace function public.claim_instagram_scheduled_post(p_account_id text)
returns setof public.instagram_scheduled_posts
language plpgsql
set search_path = ''
as $$
begin
  -- A process may die after Meta accepts a publish. Never automatically retry.
  update public.instagram_scheduled_posts
     set status = 'needs_review', error = 'Publishing was interrupted. Check Instagram before rescheduling.',
         updated_at = now()
   where account_id = p_account_id and status = 'publishing'
     and updated_at < now() - interval '10 minutes';
  return query
  update public.instagram_scheduled_posts
     set status = 'publishing', updated_at = now()
   where id = (
     select id from public.instagram_scheduled_posts
      where account_id = p_account_id and status = 'scheduled' and scheduled_at <= now()
      order by scheduled_at, id
      for update skip locked limit 1
   ) returning *;
end;
$$;
revoke all on function public.claim_instagram_scheduled_post(text) from public, anon, authenticated;
grant execute on function public.claim_instagram_scheduled_post(text) to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
