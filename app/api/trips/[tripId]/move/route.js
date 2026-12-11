// POST /api/trips/:tripId/move  moves one card to another day, or back to the bank.
// Body: { cardId, dayIndex, atMinute? }   dayIndex 0 = first day; null = back to the bank.
// atMinute (minutes after midnight) is sent when a stop is dragged to a time
// on the calendar: the stop takes that place in the day.
// A stop dragged to a time remembers it (it is pinned), so later changes to the
// day keep it there. Moving it without a time, or to the bank, forgets the pin.
// Body { cardId, durationMin } instead makes a visit longer or shorter.
// The days involved are re-timed. If the move cannot work (the place is closed
// that day, or nothing fits), it answers 409 with the reason and changes nothing.

import { getTrip, listCards, saveMove, updateCard } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { countDays, moveCard, moveCardToTime, resizeCard } from "@/lib/itinerary";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { cardId, dayIndex, atMinute, durationMin, unpin } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);

  const toDay = dayIndex === null || dayIndex === undefined ? null : Number(dayIndex);
  if (toDay !== null && !(Number.isInteger(toDay) && toDay >= 0 && toDay < countDays(trip))) {
    return problem("That day is not part of the trip.");
  }

  // Body { cardId, unpin: true } only forgets a stop's pinned time (used by Undo).
  if (unpin) {
    await updateCard(cardId, { pinned_min: null });
    return json({ ok: true });
  }

  const cards = await listCards(tripId);

  // A visit made longer or shorter.
  if (Number.isFinite(Number(durationMin)) && durationMin != null) {
    const resized = resizeCard(trip, cards, cardId, Number(durationMin));
    if (!resized.ok) return problem(resized.reason, 409);
    await updateCard(cardId, { duration_min: resized.minutes });
    await saveMove(resized.days, null);
    return json({ ok: true, minutes: resized.minutes });
  }

  const timed = toDay !== null && Number.isFinite(Number(atMinute)) && atMinute !== null;
  const result = timed ? moveCardToTime(trip, cards, cardId, toDay, Number(atMinute)) : moveCard(trip, cards, cardId, toDay);
  if (!result.ok) return problem(result.reason, 409);

  await saveMove(result.days, result.toBank ? cardId : null, { cardId, minute: timed ? result.start : null });
  return json({ ok: true, start: result.start ?? null });
}
