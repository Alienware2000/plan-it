-- Fields the itinerary generator fills in.

alter table cards add column plan_note text;          -- why a card was left in the bank, e.g. "Days are full"
alter table trips add column planned_at timestamptz;  -- when the itinerary was last generated (null = never)
