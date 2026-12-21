// POST /api/trips/:tripId/claim  "Save to my trips".
// Body: { member }
// An organizer who started a trip before signing in adds it to their
// account, so it shows on "Your trips" and they are recognised as the
// organizer on any device.

import { getAccount } from "@/lib/auth";
import { organizerOf } from "@/lib/cards";
import { getTrip, setTripOwner } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member } = await readBody(request);
  const account = await getAccount();
  if (!account) return problem("Sign in first, then save the trip.", 401);

  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  // Only the organizer of the trip can take it, and only while nobody has.
  if (typeof member !== "string" || member !== organizerOf(trip)) return problem("Only the organizer can save this trip to an account.", 403);
  if (trip.owner_account === account.id) return json({ ok: true });
  if (trip.owner_account) return problem("This trip is already saved to another account.", 409);

  await setTripOwner(tripId, account.id);
  return json({ ok: true });
}
