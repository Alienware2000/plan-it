// POST /api/trips/:tripId/plan-update  posts the plan into the group chat.
// Body: { member }
//
// Export, "Group chat" calls this. The summary is written here on the server
// from the saved plan (lib/plan-summary.js, the same code the PDF uses), so
// what lands in the chat is always the plan as it really is. It is saved as
// one "plan_update" message, which the chat shows as a "Plan update" card.

import { getTrip, insertPlanUpdate, listCards } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";
import { planSummary, planUpdateText } from "@/lib/plan-summary";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member } = await readBody(request);

  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const refused = await checkMember(trip, member);
  if (refused) return refused;

  const cards = await listCards(tripId);
  if (!cards.some((card) => card.status === "scheduled")) return problem("There is no plan to post yet.");

  // The read-only share link, on whatever address the app is being used at.
  const origin = request.headers.get("origin") || new URL(request.url).origin;
  const shareUrl = trip.share_id ? `${origin}/s/${trip.share_id}` : "";

  const text = planUpdateText(planSummary(trip, cards), shareUrl);
  const message = await insertPlanUpdate({ tripId, sender: member, text });
  return json({ message }, 201);
}
