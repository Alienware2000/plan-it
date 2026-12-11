// POST /api/trips/:tripId/suggest  a member suggests a change to the plan.
//
// Members cannot change the plan themselves. They suggest a change, and the
// organizer accepts it (the change is then made) or dismisses it.
//
// Body, one of:
//   { cardId, dayIndex, member }   suggest moving a card to a day (0 = first
//                                  day), or out of the plan (dayIndex null)
//   { dismiss: id, member }        remove a suggestion: the organizer can remove
//                                  any, a member only their own

import { organizerOf } from "@/lib/cards";
import { getTrip, listCards, saveSuggestions } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { countDays, dayDate, moveCard } from "@/lib/itinerary";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const member = String(body.member || "");
  if (!trip.members.includes(member)) return problem("Pick your name first.");
  const suggestions = trip.suggestions || [];

  if (body.dismiss) {
    const kept = suggestions.filter((s) => !(s.id === body.dismiss && (member === organizerOf(trip) || s.member === member)));
    await saveSuggestions(tripId, kept);
    return json({ ok: true });
  }

  const toDay = body.dayIndex === null || body.dayIndex === undefined ? null : Number(body.dayIndex);
  if (toDay !== null && !(Number.isInteger(toDay) && toDay >= 0 && toDay < countDays(trip))) {
    return problem("That day is not part of the trip.");
  }
  const cards = await listCards(tripId);
  const card = cards.find((c) => c.id === body.cardId);
  if (!card) return problem("That idea is not in this trip.", 404);

  // Do not pass on a suggestion that could not work (the place is closed that day, or the day is full).
  const check = moveCard(trip, cards, card.id, toDay);
  if (!check.ok) return problem(check.reason, 409);

  const weekday = toDay === null ? "" : dayDate(trip.start_date, toDay).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  let text = `take ${card.name} out of the plan`;
  if (toDay !== null) text = `${card.status === "scheduled" ? "move" : "add"} ${card.name} to ${weekday}`;

  const suggestion = { id: Math.random().toString(36).slice(2, 10), member, cardId: card.id, dayIndex: toDay, text, at: new Date().toISOString() };
  // One open suggestion per person per card: a new one replaces the old one.
  const kept = suggestions.filter((s) => !(s.member === member && s.cardId === card.id)).slice(-19);
  await saveSuggestions(tripId, [...kept, suggestion]);
  return json({ ok: true, suggestion });
}
