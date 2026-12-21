-- Organizer accounts. Friends still never need one: anyone with the trip link
-- joins by picking their name. An account only lets an organizer keep all
-- their trips in one place and be recognised on any device.

create table if not exists accounts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,          -- always saved in lower case
  name          text not null,                 -- how the organizer is greeted, e.g. "Alex"
  password_hash text,                          -- empty for someone who only ever used Google
  google_sub    text unique,                   -- Google's id for this person, when they signed in with Google
  created_at    timestamptz not null default now()
);

-- One row per signed-in browser. The browser holds a random token in a
-- cookie; only a fingerprint (hash) of it is kept here.
create table if not exists sessions (
  token_hash text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_account on sessions(account_id);

-- The account a trip belongs to. Empty for trips made without signing in.
alter table trips add column if not exists owner_account uuid references accounts(id) on delete set null;
create index if not exists trips_owner on trips(owner_account);

alter table accounts enable row level security;
alter table sessions enable row level security;
