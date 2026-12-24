alter table public.instagram_scheduled_posts
  add column if not exists media_type text not null default 'IMAGE'
    check (media_type in ('IMAGE','REELS')),
  add column if not exists container_id text,
  add column if not exists processing_started_at timestamptz;
alter table public.instagram_scheduled_posts
  drop constraint if exists instagram_scheduled_posts_status_check;
alter table public.instagram_scheduled_posts
  add constraint instagram_scheduled_posts_status_check
  check (status in ('scheduled','processing','publishing','published','canceled','failed','needs_review'));
create index if not exists instagram_processing_reels
  on public.instagram_scheduled_posts (updated_at) where status = 'processing';

create or replace function public.claim_instagram_scheduled_post(p_account_id text)
returns setof public.instagram_scheduled_posts
language plpgsql
set search_path = ''
as $$
begin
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
      where account_id = p_account_id
        and ((status = 'scheduled' and scheduled_at <= now())
          or (status = 'processing' and updated_at <= now() - interval '45 seconds'))
      order by case when status = 'scheduled' then scheduled_at else updated_at end, id
      for update skip locked limit 1
   ) returning *;
end;
$$;
revoke all on function public.claim_instagram_scheduled_post(text) from public, anon, authenticated;
grant execute on function public.claim_instagram_scheduled_post(text) to service_role;
