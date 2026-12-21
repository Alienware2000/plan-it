// POST /api/trips/:tripId/legs  the organizer chooses how the group travels
// between two stops that are next to each other on the plan.
// Body: { member, fromId, toId, mode }   mode is "walk", "transit", "drive" or
//       "bike"; null goes back to the app's own guess.
//
// The choice is saved on the trip under that pair of stops (trip.legs), so it
// is still there after a reload and after "Rebuild from votes" whenever the
// same two stops are next to each other. The times are estimates worked out
// from the distance (lib/travel.js); no maps service is asked.
// After saving, the stops after that leg which are not locked are re-timed.

import { organizerOf } from "@/lib/cards";
import { getTrip, listCards, noteChange, saveMove, setLeg } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { retimeAfterLeg } from "@/lib/itinerary";
import { MODES, MODE_LABELS, legText } from "@/lib/travel";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member, fromId, toId, mode } = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  if (member !== organizerOf(trip)) return problem(`Only ${organizerOf(trip)} can change the plan.`, 403);
  if (mode !== null && !MODES.includes(mode)) return problem("Pick walk, transit, drive or bike.");

  const cards = await listCards(tripId);
  const from = cards.find((card) => card.id === fromId);
  const to = cards.find((card) => card.id === toId);
  if (!from || !to) return problem("Those stops are no longer in the trip.", 404);

  const legs = await setLeg(trip, fromId, toId, mode);
  const result = retimeAfterLeg({ ...trip, legs }, cards, fromId, toId);
  if (!result.ok) return problem(result.reason, 409);
  await saveMove(result.days, null);
  await noteChange(tripId, member, `set ${from.name} to ${to.name} to ${mode ? MODE_LABELS[mode].toLowerCase() : "the usual way"} (${legText(result.minutes, null).replace(" travel", "")})`);
  return json({ ok: true, minutes: result.minutes, legs });
}
