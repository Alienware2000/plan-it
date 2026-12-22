// POST /api/trips/:tripId/members  Body: { name }
// A friend who was not on the list adds themselves ("Not on the list?").

import { addMembers, getTrip } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

const MOST_PEOPLE = 20;

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  if (!name) return problem("Type your name.");
  if (trip.members.some((member) => member.toLowerCase() === name.toLowerCase())) {
    return problem(`There is already a ${name} on this trip. If that is you, tap the name. If not, add a last initial.`, 409);
  }
  if (trip.members.length >= MOST_PEOPLE) return problem(`A trip can have up to ${MOST_PEOPLE} people.`, 409);
  await addMembers(trip, [name]);
  return json({ name }, 201);
}
