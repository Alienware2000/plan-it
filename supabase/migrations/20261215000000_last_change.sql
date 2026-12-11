-- The most recent change to the plan and who made it, so everyone looking at
-- the trip can be told: { id, member, text, at }.
alter table trips add column if not exists last_change jsonb;
