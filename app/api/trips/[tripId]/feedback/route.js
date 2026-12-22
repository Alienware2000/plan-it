// POST /api/trips/:tripId/feedback  a member answers "Enjoyed?" on a stop.
// Body: { member, cardId, answer }   answer is "yes", "mid", "no" or "again";
//       null takes the answer back.
// Every member can answer, once per stop (answering again replaces it).

import { FEEDBACK_ANSWERS } from "@/lib/cards";
import { getCard, getTrip, setFeedback } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member, cardId, answer } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const refused = await checkMember(trip, member);
  if (refused) return refused;
  if (answer !== null && !FEEDBACK_ANSWERS.includes(answer)) return problem("Pick Yes, Mid, No or Go again.");
  const card = await getCard(cardId);
  if (!card || card.trip_id !== tripId) return problem("That stop is not in this trip.", 404);

  await setFeedback(cardId, member, answer);
  return json({ ok: true });
}
