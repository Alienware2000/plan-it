// Who is going to what. A stop can be for some of the group only ("Who is
// going" on its details). Everybody sees the plan without the stops they are
// not going to; the organizer runs the plan and always sees all of it.

import { guestsOf } from "./cards.js";
import { travelMinutes } from "./travel.js";

export const isGoing = (card, trip, name) => guestsOf(card, trip).includes(name);

// The plan as one person sees it: { cards, hidden }.
//   cards   every card except the planned stops this person is not going to
//   hidden  how many were left out
// Skipping a stop changes how you get to the next one, so that travel time is
// worked out again from the last stop the person does go to.
export function planFor(name, trip, cards) {
  const out = new Set(cards.filter((card) => card.status === "scheduled" && !isGoing(card, trip, name)).map((card) => card.id));
  if (out.size === 0) return { cards, hidden: 0 };

  const travel = {}; // card id -> the new travel time
  const planned = cards.filter((card) => card.status === "scheduled").sort((a, b) => a.day_index - b.day_index || a.start_min - b.start_min);
  let previous = null;
  let skipped = false;
  for (const card of planned) {
    if (previous && previous.day_index !== card.day_index) { previous = null; skipped = false; }
    if (out.has(card.id)) { skipped = true; continue; }
    if (skipped) travel[card.id] = previous ? travelMinutes(previous, card, trip.legs) : 0;
    previous = card;
    skipped = false;
  }
  return {
    cards: cards.filter((card) => !out.has(card.id)).map((card) => (card.id in travel ? { ...card, travel_min: travel[card.id] } : card)),
    hidden: out.size,
  };
}
