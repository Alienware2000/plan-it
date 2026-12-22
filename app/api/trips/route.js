// POST /api/trips  creates a trip and returns it.
// A trip started by someone who is signed in belongs to their account, so it
// shows on "Your trips". Without an account the trip works just the same.

import { getAccount } from "@/lib/auth";
import { createTrip, touchActivity } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { lockNewTrip } from "@/lib/organizer";
import { datesProblem } from "@/lib/trip-dates";

export async function POST(request) {
  const body = await readBody(request);
  const name = String(body.name || "").trim().slice(0, 80);
  const destination = String(body.destination || "").trim().slice(0, 120);
  const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  const members = (Array.isArray(body.members) ? body.members : []).map((m) => String(m).trim().slice(0, 40)).filter(Boolean);
  // "Sam" and "sam" are one person.
  const uniqueMembers = members.filter((name, i) => members.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i);

  if (!name || !destination) return problem("Give the trip a name and a destination.");
  if (!isDate(body.startDate) || !isDate(body.endDate)) return problem("Pick the trip's start and end dates.");
  const wrong = datesProblem(body.startDate, body.endDate);
  if (wrong) return problem(wrong);
  if (uniqueMembers.length === 0) return problem("Add at least one person.");
  if (uniqueMembers.length > 20) return problem("A trip can have up to 20 people.");

  const account = await getAccount();
  const trip = await createTrip({
    name,
    destination,
    startDate: body.startDate,
    endDate: body.endDate,
    members: uniqueMembers,
    ownerAccount: account ? account.id : null,
  });
  // From now on only this browser (or the account) can run the trip.
  await lockNewTrip(trip.id, { keep: !account });
  // Whoever makes the trip is its organizer and has joined it, so "Your trips"
  // and the People view count them from the start.
  await touchActivity(trip.id, trip.organizer).catch(() => {}); // never a reason to fail
  // The owner's account id stays on the server (as in GET /api/trips/:tripId).
  const { owner_account: owner, ...shown } = trip;
  return json({ trip: { ...shown, has_owner: Boolean(owner) } }, 201);
}
