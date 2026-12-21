-- Public vocabulary labels only. Null indicates a feed without description text.
alter table public.job_listings add column if not exists skill_signals text[];

-- Replace only the assessment. A different revision means another check won
-- the race. Keep application dates, stage, preferences and outcomes intact.
create or replace function public.refresh_opportunity_fit(
  p_id uuid, p_expected text, p_version text, p_requirements jsonb,
  p_score numeric, p_gaps jsonb
) returns setof public.career_opportunities
language sql security invoker set search_path = public as $$
  update public.career_opportunities o
  set fit_score = p_score,
      fit_reasons = p_gaps,
      posting = (o.posting - 'fixes') || jsonb_build_object(
        'fit_version',p_version,'fit_checked_at',now(),'previous_fit',o.fit_score)
  where o.id = p_id and o.user_id = auth.uid()
    and (o.posting->>'fit_version') is not distinct from p_expected
    and o.posting->'requirements' = p_requirements
    and o.stage in ('considering','applied','screening','interviewing')
  returning o.*;
$$;
revoke all on function public.refresh_opportunity_fit(uuid,text,text,jsonb,numeric,jsonb) from public, anon;
grant execute on function public.refresh_opportunity_fit(uuid,text,text,jsonb,numeric,jsonb) to authenticated;
