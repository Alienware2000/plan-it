// POST /api/trips/:tripId/votes  Body: { cardId, member, liked }
// liked: true = like, false = skip, null = take the vote back.

import { clearVote, getCard, getTrip, setVote } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { cardId, member, liked } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const refused = await checkMember(trip, member);
  if (refused) return refused;
  if (!cardId) return problem("cardId is required.");
  const card = await getCard(cardId);
  if (!card || card.trip_id !== tripId) return problem("That idea is not in this trip.", 404);

  if (liked === null || liked === undefined) await clearVote(cardId, member);
  else await setVote(cardId, member, Boolean(liked));
  return json({ ok: true });
}
