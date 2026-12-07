-- Coaching library is server-only (2026-12-07). Before this, knowledge_sources, knowledge_items
-- and question_archetypes were readable by anyone holding the publishable key. The API now reads
-- them with the service role (api/chat.js, api/gap-analysis.js: LIBRARY_KEY), which bypasses RLS,
-- so dropping the public policies and grants removes browser access without breaking coaching.
-- RLS stays enabled; with no policies, anon and authenticated get nothing.

drop policy if exists "knowledge_sources: public read" on knowledge_sources;
drop policy if exists "knowledge_items: public read" on knowledge_items;
drop policy if exists "question_archetypes: public read" on question_archetypes;

revoke select on knowledge_sources from anon, authenticated;
revoke select on knowledge_items from anon, authenticated;
revoke select on question_archetypes from anon, authenticated;
