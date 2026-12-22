-- Several people often change one trip at the same moment. If the server reads
-- a list, adds a line and writes the whole list back, the last one to write
-- erases the others. These functions let the database do the adding, one
-- change after the other, so nobody is lost.

-- New people on a trip (at most 20). A name that is already there is skipped,
-- also when it is written with other capitals.
create or replace function add_members(trip text, names text[]) returns void
language sql set search_path = public as $$
  update trips t set members = t.members || coalesce((
    select jsonb_agg(fresh.name order by fresh.place)
    from (
      select one.name, one.place, row_number() over (order by one.place) as turn
      from unnest(names) with ordinality as one(name, place)
      where not exists (select 1 from jsonb_array_elements_text(t.members) as old(name) where lower(old.name) = lower(one.name))
    ) as fresh
    where fresh.turn <= 20 - jsonb_array_length(t.members)
  ), '[]'::jsonb)
  where t.id = trip;
$$;

-- A new suggestion. It replaces the same person's older one about the same
-- card, and only the latest 20 are kept.
create or replace function add_suggestion(trip text, suggestion jsonb) returns void
language sql set search_path = public as $$
  update trips t set suggestions = coalesce((
    select jsonb_agg(kept.one order by kept.place)
    from (
      select old.one, old.place, row_number() over (order by old.place desc) as turn
      from jsonb_array_elements(t.suggestions) with ordinality as old(one, place)
      where not (old.one->>'member' = suggestion->>'member' and old.one->>'cardId' = suggestion->>'cardId')
    ) as kept
    where kept.turn <= 19
  ), '[]'::jsonb) || jsonb_build_array(suggestion)
  where t.id = trip;
$$;

-- Takes suggestions away: one by its id, or all of them about one card.
create or replace function drop_suggestions(trip text, suggestion_id text, card_id text) returns void
language sql set search_path = public as $$
  update trips t set suggestions = coalesce((
    select jsonb_agg(old.one order by old.place)
    from jsonb_array_elements(t.suggestions) with ordinality as old(one, place)
    where old.one->>'id' is distinct from suggestion_id
      and (card_id is null or old.one->>'cardId' is distinct from card_id)
  ), '[]'::jsonb)
  where t.id = trip;
$$;

-- Only the app's server may call these.
revoke all on function add_members(text, text[]) from public, anon, authenticated;
revoke all on function add_suggestion(text, jsonb) from public, anon, authenticated;
revoke all on function drop_suggestions(text, text, text) from public, anon, authenticated;
grant execute on function add_members(text, text[]) to service_role;
grant execute on function add_suggestion(text, jsonb) to service_role;
grant execute on function drop_suggestions(text, text, text) to service_role;
