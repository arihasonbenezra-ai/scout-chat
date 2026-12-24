begin;
do $$
declare
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  claimed uuid;
begin
  if has_table_privilege('anon','public.instagram_scheduled_posts','SELECT') or
     has_table_privilege('authenticated','public.instagram_scheduled_posts','UPDATE') or
     has_function_privilege('anon','public.claim_instagram_scheduled_post(text)','EXECUTE') then
    raise exception 'Queue exposed to a public role';
  end if;
  insert into public.instagram_scheduled_posts
    (id,account_id,username,caption,image_path,scheduled_at)
  values
    (first_id,'scheduler-test','test','First','test.jpg',now()-interval '2 minutes'),
    (second_id,'scheduler-test','test','Second','test.jpg',now()-interval '1 minute');
  select id into claimed from public.claim_instagram_scheduled_post('scheduler-test');
  if claimed is distinct from first_id then raise exception 'Oldest post was not claimed'; end if;
  select id into claimed from public.claim_instagram_scheduled_post('scheduler-test');
  if claimed is distinct from second_id then raise exception 'Claim repeated a post'; end if;
  if exists(select 1 from public.claim_instagram_scheduled_post('scheduler-test')) then
    raise exception 'Already claimed post was returned';
  end if;
  update public.instagram_scheduled_posts set updated_at=now()-interval '11 minutes'
    where id=first_id;
  perform public.claim_instagram_scheduled_post('scheduler-test');
  if not exists(select 1 from public.instagram_scheduled_posts where id=first_id and status='needs_review')
    then raise exception 'Interrupted post did not require review'; end if;
end $$;

do $$
declare test_id uuid := gen_random_uuid(); claimed uuid;
begin
  insert into public.instagram_scheduled_posts
    (id,account_id,username,caption,image_path,scheduled_at,status,media_type,container_id,updated_at)
  values
    (test_id,'reel-scheduler-test','test','Reel','test.mp4',now()-interval '2 minutes',
     'processing','REELS','container',now()-interval '1 minute');
  select id into claimed from public.claim_instagram_scheduled_post('reel-scheduler-test');
  if claimed is distinct from test_id then raise exception 'Processing Reel not claimed'; end if;
  if not exists(select 1 from public.instagram_scheduled_posts
      where id=test_id and container_id='container' and status='publishing') then
    raise exception 'Reel container was not retained';
  end if;
  update public.instagram_scheduled_posts set status='processing',updated_at=now() where id=test_id;
  if exists(select 1 from public.claim_instagram_scheduled_post('reel-scheduler-test')) then
    raise exception 'Reel polled without cooldown';
  end if;
end $$;
rollback;
