// POST /api/trips/:tripId/itinerary  builds the itinerary from the current
// votes and saves it. Running it again rebuilds it from scratch.

import { organizerOf } from "@/lib/cards";
import { getTrip, listCards, noteChange, saveItinerary } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { generateItinerary } from "@/lib/itinerary";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member } = await readBody(request).catch(() => ({}));
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  // Only the organizer builds the plan (going by the name they picked; there are no logins).
  if (member && member !== organizerOf(trip)) return problem(`Only ${organizerOf(trip)} can make the plan.`, 403);

  const cards = await listCards(tripId);
  if (!cards.some((card) => card.likes.length > 0)) {
    return problem("Nobody has liked an idea yet. Vote on a few first.");
  }

  const plan = generateItinerary(trip, cards);
  await saveItinerary(tripId, plan);
  await noteChange(tripId, member, trip.planned_at ? "rebuilt the plan from votes" : "made the plan");
  return json({ plan });
}
