// POST /api/trips/:tripId/votes  Body: { cardId, member, liked }
// liked: true = like, false = skip, null = take the vote back.

import { clearVote, getTrip, setVote } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { cardId, member, liked } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  if (!trip.members.includes(member)) return problem("Pick your name first.");
  if (!cardId) return problem("cardId is required.");

  if (liked === null || liked === undefined) await clearVote(cardId, member);
  else await setVote(cardId, member, Boolean(liked));
  return json({ ok: true });
}
