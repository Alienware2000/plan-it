// POST /api/demo  makes a private copy of the Tokyo demo trip for one visitor.
//
// The home page's "Open the Tokyo demo trip" button calls this, so everyone
// who tries the demo gets their own trip and nobody sees a stranger's changes.
// The copy is made from "tokyo-template", a clean trip the seed script writes
// and no page ever opens. (/t/tokyo is still there as the one shared demo.)

import { copyTrip, touchActivity } from "@/lib/db";
import { json, problem } from "@/lib/http";
import { lockNewTrip } from "@/lib/organizer";

export async function POST() {
  const trip = await copyTrip("tokyo-template");
  if (!trip) return problem("The demo is not set up yet.", 404);
  // The visitor is the organizer of their copy, and has joined it.
  await lockNewTrip(trip.id, { keep: true });
  await touchActivity(trip.id, trip.organizer).catch(() => {}); // never a reason to fail
  return json({ tripId: trip.id, me: trip.organizer }, 201);
}
