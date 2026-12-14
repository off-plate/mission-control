-- Prospects get their own table (2026-12-14). They were 65% of the 2.2 MB mc_state row, so every task tick
-- re-read and re-wrote 1.4 MB of outreach history it never touched, and the small database timed out.
-- One row per prospect: a change to one writes a few KB. Same owner-only rule as mc_state.
create table if not exists mc_prospects (
  id         text not null,
  owner      uuid not null references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);
alter table mc_prospects enable row level security;
drop policy if exists mc_prospects_own on mc_prospects;
create policy mc_prospects_own on mc_prospects for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
