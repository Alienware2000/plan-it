// POST /api/trips/:tripId/claim  "Save to my trips".
// Body: { member }
// An organizer who started a trip before signing in adds it to their
// account, so it shows on "Your trips" and they are recognised as the
// organizer on any device.

import { getAccount } from "@/lib/auth";
import { getTrip, setTripOwner } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkOrganizer, forgetKey } from "@/lib/organizer";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member } = await readBody(request);
  const account = await getAccount();
  if (!account) return problem("Sign in first, then save the trip.", 401);

  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  // Only the organizer of the trip can take it, and only while nobody has.
  if (trip.owner_account === account.id) return json({ ok: true });
  if (trip.owner_account) return problem("This trip is already saved to another account.", 409);
  const refused = await checkOrganizer(trip, member, "save this trip to an account");
  if (refused) return refused;

  await setTripOwner(tripId, account.id);
  // The account is the proof from now on, so signing out really signs out.
  await forgetKey(tripId);
  return json({ ok: true });
}
