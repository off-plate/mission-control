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

-- A device still running the old app saves the whole state, prospects included. Once the table holds rows, a
-- save that carries them has them moved into mc_prospects (only rows whose updatedAt is newer) and taken out of
-- the main row, so an old tab can neither re-fatten the row nor lose its edits. New code never sends them.
create or replace function mc_state_split_prospects() returns trigger language plpgsql as $$
begin
  if NEW.data ? 'prospects' and jsonb_typeof(NEW.data->'prospects') = 'array'
     and exists (select 1 from mc_prospects where owner = NEW.owner) then
    insert into mc_prospects (id, owner, data, updated_at)
    select p->>'id', NEW.owner, p, now() from jsonb_array_elements(NEW.data->'prospects') p where p->>'id' is not null
    on conflict (owner, id) do update set data = excluded.data, updated_at = now()
      where mc_prospects.data is distinct from excluded.data
        and coalesce((mc_prospects.data->>'updatedAt')::numeric, 0) < coalesce((excluded.data->>'updatedAt')::numeric, 0);
    NEW.data := NEW.data - 'prospects';
  end if;
  return NEW;
end $$;
drop trigger if exists mc_state_split_prospects on mc_state;
create trigger mc_state_split_prospects before insert or update on mc_state for each row execute function mc_state_split_prospects();
