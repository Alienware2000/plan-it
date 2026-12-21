-- Everything the plan gained for the final version: custom events, stays and
-- flights, duplicates, reservations, notes and guests on a stop, the travel
-- mode chosen between two stops, "Enjoyed?" answers, who has seen what, and
-- plan updates in the group chat.
-- Every column has a default, so trips made before this keep working.

-- ---------- cards ----------

-- What a card is. An "idea" is a place the group suggested: it lives in the
-- Activity Bank and is voted on. The others are added straight to the plan by
-- the organizer and are never shown in the bank or the vote deck:
--   event   anything with a time, e.g. "Group dinner at the Airbnb"
--   stay    a hotel or Airbnb; it may run over several nights
--   flight  a flight or other fixed travel, e.g. "Flight to London"
alter table cards add column if not exists kind text not null default 'idea'
  check (kind in ('idea', 'event', 'stay', 'flight'));

-- A duplicate ("Cafe Nata on Monday too") is its own card that remembers the
-- idea it was copied from. It is on the calendar but not in the bank or the
-- vote deck. Deleting the idea deletes its copies.
alter table cards add column if not exists copy_of uuid references cards(id) on delete cascade;

-- A reservation, or anything else that must not move: the stop stays at its
-- day and time (day_index, start_min, duration_min) until it is unlocked.
alter table cards add column if not exists reserved boolean not null default false;

-- The organizer's own description of a stop ("Meet at the east exit").
-- (The older `note` column is the one line on why a place is worth going.)
alter table cards add column if not exists notes text;

-- Who is going, as member names: ["Maya", "Jordan"]. Empty means everyone.
alter table cards add column if not exists guests jsonb;

-- A link the organizer attached: a ticket, a booking, a menu.
alter table cards add column if not exists attachment_link text;

-- An event's end time needs no column of its own: it ends duration_min
-- minutes after it starts. A stay over several nights simply has a long
-- duration (see cardEnd in lib/cards.js).

-- ---------- trips ----------

-- How the group gets from one stop to the next, when the organizer chose:
--   { "<from card id>><to card id>": "walk" | "transit" | "drive" | "bike" }
-- A pair that is not listed uses the app's own guess (see lib/travel.js).
alter table trips add column if not exists legs jsonb not null default '{}';

-- ---------- "Enjoyed?" ----------

-- Each member's answer for a stop: yes, mid, no, or again ("Go again").
create table if not exists stop_feedback (
  card_id    uuid not null references cards(id) on delete cascade,
  member     text not null,
  answer     text not null check (answer in ('yes', 'mid', 'no', 'again')),
  created_at timestamptz not null default now(),
  primary key (card_id, member)
);

-- ---------- who has done what ----------

-- One row per member of a trip, filled in as they use it. A member with no
-- row has not opened the trip link yet.
create table if not exists member_activity (
  trip_id      text not null references trips(id) on delete cascade,
  member       text not null,
  joined_at    timestamptz not null default now(), -- when they first picked their name
  last_seen_at timestamptz not null default now(), -- the last time they had the trip open
  plan_seen_at timestamptz,                        -- the last time they looked at the plan
  chat_read_at timestamptz,                        -- the last time they had the group chat open
  primary key (trip_id, member)
);

-- ---------- group chat ----------

-- "chat" is a message someone wrote. "plan_update" is a summary of the plan
-- that the organizer posted from Export; it is shown as a card in the chat.
alter table messages add column if not exists kind text not null default 'chat'
  check (kind in ('chat', 'plan_update'));

alter table stop_feedback   enable row level security;
alter table member_activity enable row level security;
