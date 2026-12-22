// POST /api/trips/:tripId/going  a member says whether they are going to a stop.
// Body: { member, cardId, going }   going is true or false
// Everybody can answer for themselves. The organizer can change it for anyone
// in the stop's edit form (see ../stops/route.js).

import { guestsOf } from "@/lib/cards";
import { getCard, getTrip, noteChange, updateCard } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member, cardId, going } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const refused = await checkMember(trip, member);
  if (refused) return refused;
  if (typeof going !== "boolean") return problem("Say whether you are going.");
  const card = cardId ? await getCard(cardId) : null;
  if (!card || card.trip_id !== tripId || card.status !== "scheduled") return problem("That stop is no longer in the plan.", 404);

  const now = guestsOf(card, trip);
  if (now.includes(member) === going) return json({ ok: true });
  const names = trip.members.filter((name) => (name === member ? going : now.includes(name)));
  // An empty list would mean "everyone", so the last person cannot leave it.
  if (names.length === 0) return problem("You are the only one going. Take the stop out of the plan instead.", 409);
  await updateCard(card.id, { guests: names.length === trip.members.length ? null : names });
  await noteChange(tripId, member, going ? `joined ${card.name}` : `is not going to ${card.name}`);
  return json({ ok: true });
}
