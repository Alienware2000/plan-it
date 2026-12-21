// POST /api/trips/:tripId/move  moves one card to another day, or out of the plan.
// Body: { cardId, dayIndex, atMinute? }   dayIndex 0 = first day; null = out of the plan.
// atMinute (minutes after midnight) is sent when a stop is dragged to a time
// on the calendar: the stop starts then, and the stops in its way move later.
// A stop dragged to a time remembers it (it is pinned), so later changes to the
// day keep it there. Moving it without a time, or out of the plan, forgets the pin.
// Body { cardId, durationMin } instead makes a visit longer or shorter.
// `member` (who is doing it) is noted with the change so the others can be told.
//
// The organizer has the final say. A move is only refused for a hard fact:
// the place is closed then, or the stop is a locked reservation. It then
// answers 409 with the reason and changes nothing.

import { formatSpan, formatTime, organizerOf } from "@/lib/cards";
import { getTrip, listCards, noteChange, updateCard } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { countDays, dayDate, resizeCard } from "@/lib/itinerary";
import { applyMove, applyPlacement } from "@/lib/plan-changes";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { cardId, dayIndex, atMinute, durationMin, unpin, member } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);

  const toDay = dayIndex === null || dayIndex === undefined ? null : Number(dayIndex);
  if (toDay !== null && !(Number.isInteger(toDay) && toDay >= 0 && toDay < countDays(trip))) {
    return problem("That day is not part of the trip.");
  }

  // Only the organizer changes the plan. (Friends have no logins, so this goes
  // by the name the person picked when they opened the trip.)
  if (member && member !== organizerOf(trip)) return problem(`Only ${organizerOf(trip)} can change the plan.`, 403);

  // Body { cardId, unpin: true } only forgets a stop's pinned time (used by Undo).
  if (unpin) {
    await updateCard(cardId, { pinned_min: null });
    return json({ ok: true });
  }

  const cards = await listCards(tripId);
  const card = cards.find((c) => c.id === cardId);
  if (!card) return problem("That stop is no longer in the trip.", 404);

  // A visit made longer or shorter.
  if (Number.isFinite(Number(durationMin)) && durationMin != null) {
    const resized = resizeCard(trip, cards, cardId, Number(durationMin));
    if (!resized.ok) return problem(resized.reason, 409);
    const placed = await applyPlacement(trip, cards, cardId, { dayIndex: card.day_index, startMin: card.start_min, durationMin: resized.minutes });
    await noteChange(tripId, member, `changed ${card.name} to ${formatSpan(resized.minutes)}`);
    // `start` is sent back too: a longer visit may have to start earlier to end before the place closes.
    return json({ ok: true, minutes: resized.minutes, start: placed.start ?? card.start_min });
  }

  const timed = toDay !== null && Number.isFinite(Number(atMinute)) && atMinute !== null;
  const result = await applyMove(trip, cards, cardId, toDay, timed ? Number(atMinute) : null);
  if (!result.ok) return problem(result.reason, 409);

  // Say what happened, for everyone else looking at the trip.
  const weekday = toDay === null ? "" : dayDate(trip.start_date, toDay).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  let what = result.deleted ? `deleted ${card.name}` : `took ${card.name} out of the plan`;
  if (timed) what = `moved ${card.name} to ${weekday} at ${formatTime(result.start)}`;
  else if (toDay !== null) what = `${card.status === "scheduled" ? "moved" : "added"} ${card.name} to ${weekday}`;
  await noteChange(tripId, member, what);

  return json({ ok: true, start: result.start ?? null, deleted: result.deleted });
}
