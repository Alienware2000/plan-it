-- The organizer's private key for a trip. Whoever holds it (in a cookie on
-- their browser) runs the trip. Picking the organizer's name is not enough.
--
-- It is a table of its own, not a column on trips, so that it can never be
-- sent to a browser by accident along with the trip.
create table if not exists organizer_keys (
  trip_id    text primary key references trips(id) on delete cascade,
  key        text not null,
  -- A trip made before keys existed stays open to the organizer's name until
  -- its organizer opens their private link for the first time. Then it locks.
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

alter table organizer_keys enable row level security;
