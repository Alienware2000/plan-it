-- Which WhatsApp messages a trip has already read, so a newer export of the
-- same group chat only adds what is new.

create table chat_imports (
  trip_id text not null references trips(id) on delete cascade,
  key     text not null,            -- a short fingerprint of one message
  primary key (trip_id, key)
);
