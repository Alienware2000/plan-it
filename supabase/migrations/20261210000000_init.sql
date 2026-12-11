-- Plan-It database. Four tables, no logins.
-- The app talks to these only from the server (see lib/db.js), using the
-- service key, so row level security is on with no public policies.

create table trips (
  id          text primary key,              -- short id used in the trip link
  name        text not null,
  destination text not null,
  start_date  date not null,
  end_date    date not null,
  members     jsonb not null default '[]',   -- ["Alex", "Maya", ...]
  day_start   int  not null default 540,     -- 9:00, in minutes after midnight
  day_end     int  not null default 1260,    -- 21:00
  share_id    text unique,                   -- id used in the read-only share link
  created_at  timestamptz not null default now()
);

create table cards (
  id            uuid primary key default gen_random_uuid(),
  trip_id       text not null references trips(id) on delete cascade,
  name          text not null,
  note          text,                         -- one line on why it is worth going
  address       text,
  area          text,                         -- neighbourhood, e.g. "Shinjuku"
  lat           double precision,
  lng           double precision,
  category      text not null default 'other',-- food, sight, activity, shopping, nightlife, nature, other
  budget        text,                         -- '$', '$$', '$$$' or null for free/unknown
  duration_min  int  not null default 90,
  hours         jsonb,                        -- 7 entries, Sunday first: [open, close] in minutes, or null when closed. null = unknown
  suggested_by  text,
  source_link   text,
  source_kind   text not null default 'chat', -- chat, api, bulk, seed
  verified      boolean not null default false, -- true once Google Places confirmed the place
  status        text not null default 'idea', -- idea, scheduled
  day_index     int,                          -- 0 = first day of the trip (only when scheduled)
  start_min     int,                          -- start time, minutes after midnight
  travel_min    int,                          -- travel time from the previous stop
  created_at    timestamptz not null default now()
);
create index cards_trip on cards(trip_id);

create table votes (
  card_id uuid not null references cards(id) on delete cascade,
  member  text not null,
  liked   boolean not null,                   -- true = like, false = skip
  created_at timestamptz not null default now(),
  primary key (card_id, member)
);

create table messages (
  id         uuid primary key default gen_random_uuid(),
  trip_id    text not null references trips(id) on delete cascade,
  sender     text not null,
  text       text,
  image      text,                            -- small pasted screenshot, as a data URL
  has_image  boolean generated always as (image is not null) stored,
  status     text not null default 'reading', -- reading (cards being made), done
  card_ids   jsonb not null default '[]',     -- cards this message produced
  created_at timestamptz not null default now()
);
create index messages_trip on messages(trip_id, created_at);

alter table trips    enable row level security;
alter table cards    enable row level security;
alter table votes    enable row level security;
alter table messages enable row level security;
