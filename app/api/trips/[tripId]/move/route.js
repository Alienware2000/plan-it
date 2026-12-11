// POST /api/trips/:tripId/move  moves one card to another day, or back to the bank.
// Body: { cardId, dayIndex, atMinute? }   dayIndex 0 = first day; null = back to the bank.
// atMinute (minutes after midnight) is sent when a stop is dragged to a time
// on the calendar: the stop takes that place in the day.
// The days involved are re-timed. If the move cannot work (the place is closed
// that day, or nothing fits), it answers 409 with the reason and changes nothing.

import { getTrip, listCards, saveMove } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { countDays, moveCard, moveCardToTime } from "@/lib/itinerary";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { cardId, dayIndex, atMinute } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);

  const toDay = dayIndex === null || dayIndex === undefined ? null : Number(dayIndex);
  if (toDay !== null && !(Number.isInteger(toDay) && toDay >= 0 && toDay < countDays(trip))) {
    return problem("That day is not part of the trip.");
  }

  const cards = await listCards(tripId);
  const timed = toDay !== null && Number.isFinite(Number(atMinute)) && atMinute !== null;
  const result = timed ? moveCardToTime(trip, cards, cardId, toDay, Number(atMinute)) : moveCard(trip, cards, cardId, toDay);
  if (!result.ok) return problem(result.reason, 409);

  await saveMove(result.days, result.toBank ? cardId : null);
  return json({ ok: true, start: result.start ?? null });
}
