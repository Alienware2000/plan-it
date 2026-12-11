-- A photo for each card.

alter table cards add column image_url text;   -- the photo itself
alter table cards add column image_page text;  -- where the photo comes from, for the credit link
