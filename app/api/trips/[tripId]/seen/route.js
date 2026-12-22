// POST /api/trips/:tripId/seen  notes that a member has the trip open.
// Body: { member, plan?, chat? }
//   plan: true  they are looking at the plan
//   chat: true  they have the group chat open (this is what "Seen by" uses)
// The first call for a member is when they joined. The organizer's People
// view and the chat's read receipts are built from these.

import { after } from "next/server";
import { getTrip, touchActivity } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";
import { topUpPhotos } from "@/lib/ideas";

export const maxDuration = 30; // a photo may be looked up after the answer is sent

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member, plan, chat } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const refused = await checkMember(trip, member);
  if (refused) return refused;
  await touchActivity(tripId, member, { plan: Boolean(plan), chat: Boolean(chat) });
  // While somebody has the trip open, a card that still has no photo gets
  // another try (see topUpPhotos). It runs once the answer has been sent.
  after(() => topUpPhotos(trip).catch((error) => console.warn("Could not top up the photos:", error.message)));
  return json({ ok: true });
}
