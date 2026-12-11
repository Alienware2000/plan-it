// POST /api/trips/:tripId/move  moves one card to another day, or back to the bank.
// Body: { cardId, dayIndex }   dayIndex 0 = first day; null = back to the bank.
// The days involved are re-timed. If the move cannot work (the place is closed
// that day, or nothing fits), it answers 409 with the reason and changes nothing.

import { getTrip, listCards, saveMove } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { countDays, moveCard } from "@/lib/itinerary";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { cardId, dayIndex } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);

  const toDay = dayIndex === null || dayIndex === undefined ? null : Number(dayIndex);
  if (toDay !== null && !(Number.isInteger(toDay) && toDay >= 0 && toDay < countDays(trip))) {
    return problem("That day is not part of the trip.");
  }

  const result = moveCard(trip, await listCards(tripId), cardId, toDay);
  if (!result.ok) return problem(result.reason, 409);

  await saveMove(result.days, result.toBank ? cardId : null);
  return json({ ok: true });
}
