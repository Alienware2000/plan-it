// /api/trips/:tripId/organizer  the organizer's private link.
//
// POST { key }          someone opened the link: if the key is right, this
//                       browser runs the trip from now on.
// POST { link: true }   the organizer asks for their link's key, to open the
//                       trip on another device.
// POST { fresh: true }  the same, with a new key: the old link stops working,
//                       and so does every other browser that used it.

import { getTrip } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { acceptKey, keyForLink, organizerStatus } from "@/lib/organizer";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);

  if (body.key) {
    if (!(await acceptKey(tripId, body.key))) return problem("This organizer link no longer works. Ask for a new one, or open the trip as a friend.", 403);
    return json({ ok: true });
  }

  const { isOrganizer } = await organizerStatus(trip);
  if (!isOrganizer) return problem("Only the organizer can get this link.", 403);
  return json({ key: await keyForLink(tripId, { fresh: Boolean(body.fresh) }) });
}
