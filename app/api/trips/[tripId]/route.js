// GET /api/trips/:tripId  everything a trip page needs: the trip, its cards
// (with votes) and the chat. The page asks for this every couple of seconds,
// which is how new cards show up without a refresh.

import { getTrip, listCards, listMessages } from "@/lib/db";
import { json, problem } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const { tripId } = await params;
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const [cards, messages] = await Promise.all([listCards(tripId), listMessages(tripId)]);
  return json({ trip, cards, messages });
}
