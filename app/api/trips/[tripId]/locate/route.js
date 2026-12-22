// POST /api/trips/:tripId/locate  puts a place on the map by its address.
// Body: { member, cardId, address }
// For an idea whose spot could not be found, or was found wrong. Anyone on the
// trip can help with the ideas; a custom event, stay or flight is the organizer's.

import { isPlanOnly } from "@/lib/cards";
import { getCard, getTrip, updateCard } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { locateByAddress } from "@/lib/ideas";
import { checkMember, checkOrganizer } from "@/lib/organizer";

export const maxDuration = 30;

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  const address = String(body.address || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const card = body.cardId ? await getCard(body.cardId) : null;
  if (!card || card.trip_id !== tripId) return problem("That place is not in this trip.", 404);
  const refused = await (isPlanOnly(card) ? checkOrganizer(trip, body.member) : checkMember(trip, body.member));
  if (refused) return refused;
  if (address.length < 4) return problem("Type the street and number, or a landmark next to it.");

  const place = await locateByAddress(address, trip.destination);
  if (!place) return problem("That address was not found. Try the street and number, or a landmark next to it.", 404);
  await updateCard(card.id, place);
  return json({ ok: true });
}
