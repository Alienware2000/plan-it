-- The one person who runs the trip: they build and change the plan, import
-- the group chat and invite friends. Everyone else adds ideas, votes and
-- looks at the plan. Older trips have none set; there it is the first member.
alter table trips add column if not exists organizer text;
