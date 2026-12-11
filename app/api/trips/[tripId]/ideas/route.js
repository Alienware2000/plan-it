// POST /api/trips/:tripId/ideas  the public way in, for outside agents
// (for example Meta's Muse in WhatsApp). Needs "Authorization: Bearer <INGEST_TOKEN>".
// Body: { sender, text, link?, name?, location?, budget? }
// Described for machines in /api/openapi.json.

import { getTrip } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { createCardsFromMessage } from "@/lib/ideas";

export const maxDuration = 60;

export async function POST(request, { params }) {
  const token = process.env.INGEST_TOKEN;
  const given = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || given !== token) return problem("Missing or wrong bearer token.", 401);

  const { tripId } = await params;
  const body = await readBody(request);
  const sender = (body.sender || "").trim();
  const text = [body.text, body.link].filter(Boolean).join(" ").trim();

  if (!sender) return problem("sender is required.");
  if (!text && !body.name) return problem("Send text, a link or a name.");
  if (!(await getTrip(tripId))) return problem("Trip not found", 404);

  const { cards, duplicates } = await createCardsFromMessage(tripId, sender, text, null, {
    name: body.name,
    location: body.location,
    budget: body.budget,
    link: body.link,
    sourceKind: "api",
  });

  return json(
    {
      created: cards.map((card) => ({
        id: card.id,
        name: card.name,
        area: card.area,
        address: card.address,
        category: card.category,
        budget: card.budget,
        duration_min: card.duration_min,
        verified: card.verified,
      })),
      already_in_bank: duplicates,
    },
    201
  );
}
