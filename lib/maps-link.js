// The "Open in Google Maps" link of a card. It opens the place itself, with
// its photos, opening hours and Google's own Directions button.
//   card          an idea, stay, event or flight
//   destination   where the trip goes, for a place with no address yet
// Answers null when there is nothing Google could look up.

import { isPlanOnly } from "./cards.js";

export function mapsLink(card, destination = "") {
  let words;
  if (card.flight?.from?.name) words = card.flight.from.name;            // a flight: the airport to get to
  else if (!isPlanOnly(card)) words = [card.name, card.address || [card.area, destination].filter(Boolean).join(", ")].filter(Boolean).join(", ");
  else words = card.address || (card.lat != null ? `${card.lat},${card.lng}` : ""); // "Our Airbnb" is not a name Google knows
  return words ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(words)}` : null;
}
