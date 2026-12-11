-- A stop the organizer dragged to a time on the calendar remembers that time,
-- so later changes to the day keep it there. Empty for every other stop.
alter table cards add column if not exists pinned_min int;
