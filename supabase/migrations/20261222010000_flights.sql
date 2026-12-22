-- A flight (or train) starts in one place and ends in another.
-- { number, airline, from: { code, name, city, lat, lng }, to: { the same } }
-- The card's own lat and lng are the end nearer to the rest of the trip.
alter table cards add column if not exists flight jsonb;
