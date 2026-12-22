// POST /api/trips  creates a trip and returns it.
// A trip started by someone who is signed in belongs to their account, so it
// shows on "Your trips". Without an account the trip works just the same.

import { getAccount } from "@/lib/auth";
import { createTrip, touchActivity } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

const MOST_DAYS = 60; // longer than this is nearly always a mistyped year

export async function POST(request) {
  const body = await readBody(request);
  const name = String(body.name || "").trim().slice(0, 80);
  const destination = String(body.destination || "").trim().slice(0, 120);
  const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  const members = (Array.isArray(body.members) ? body.members : []).map((m) => String(m).trim().slice(0, 40)).filter(Boolean);
  const uniqueMembers = [...new Set(members)];

  if (!name || !destination) return problem("Give the trip a name and a destination.");
  if (!isDate(body.startDate) || !isDate(body.endDate)) return problem("Pick the trip's start and end dates.");
  if (body.endDate < body.startDate) return problem("The end date is before the start date.");
  if ((Date.parse(body.endDate) - Date.parse(body.startDate)) / 86_400_000 >= MOST_DAYS) return problem(`A trip can be up to ${MOST_DAYS} days long. Check the dates.`);
  if (uniqueMembers.length === 0) return problem("Add at least one person.");

  const account = await getAccount();
  const trip = await createTrip({
    name,
    destination,
    startDate: body.startDate,
    endDate: body.endDate,
    members: uniqueMembers.slice(0, 12),
    ownerAccount: account ? account.id : null,
  });
  // Whoever makes the trip is its organizer and has joined it, so "Your trips"
  // and the People view count them from the start.
  await touchActivity(trip.id, trip.organizer).catch(() => {}); // never a reason to fail
  // The owner's account id stays on the server (as in GET /api/trips/:tripId).
  const { owner_account: owner, ...shown } = trip;
  return json({ trip: { ...shown, has_owner: Boolean(owner) } }, 201);
}
