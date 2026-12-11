// POST /api/trips  creates a trip and returns it.

import { createTrip } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

export async function POST(request) {
  const body = await readBody(request);
  const name = (body.name || "").trim();
  const destination = (body.destination || "").trim();
  const members = (body.members || []).map((m) => String(m).trim()).filter(Boolean);
  const uniqueMembers = [...new Set(members)];

  if (!name || !destination) return problem("Give the trip a name and a destination.");
  if (!body.startDate || !body.endDate) return problem("Pick the trip's start and end dates.");
  if (body.endDate < body.startDate) return problem("The end date is before the start date.");
  if (uniqueMembers.length === 0) return problem("Add at least one person.");

  const trip = await createTrip({
    name,
    destination,
    startDate: body.startDate,
    endDate: body.endDate,
    members: uniqueMembers.slice(0, 12),
  });
  return json({ trip }, 201);
}
