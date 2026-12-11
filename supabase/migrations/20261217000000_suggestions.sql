-- Changes a member has suggested and the organizer has not yet accepted or
-- dismissed: [{ id, member, cardId, dayIndex, text, at }]. dayIndex null
-- means "take it out of the plan".
alter table trips add column if not exists suggestions jsonb not null default '[]';
