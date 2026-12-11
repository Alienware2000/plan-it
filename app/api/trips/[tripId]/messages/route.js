// POST /api/trips/:tripId/messages  a chat message from the app's chat panel.
// Body: { sender, text, image?, bulk? }
// With bulk: true, every line of text is treated as its own idea.

import { finishMessage, getTrip, insertMessage, linkWaitingForName } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { createCardsFromMessage } from "@/lib/ideas";

export const maxDuration = 60;

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  const sender = (body.sender || "").trim();
  const text = (body.text || "").trim();
  const image = typeof body.image === "string" && body.image.startsWith("data:image/") ? body.image : null;

  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  if (!trip.members.includes(sender)) return problem("Pick your name first.");
  if (!text && !image) return problem("Write a message or paste a screenshot.");
  if (image && image.length > 1_500_000) return problem("That image is too large.");

  // If we just asked this person what a link was, this message is the answer,
  // and the card it makes keeps that link as its source.
  const askedAbout = body.bulk ? null : await linkWaitingForName(tripId, sender);

  // Save the message straight away so everyone sees it while it is being read.
  const message = await insertMessage({ tripId, sender, text, image });

  let results = [];
  let status = "done";
  try {
    if (body.bulk) {
      const lines = text.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 12);
      results = await Promise.all(
        lines.map((line) => createCardsFromMessage(tripId, sender, line, null, { sourceKind: "bulk" }))
      );
    } else {
      results = [await createCardsFromMessage(tripId, sender, text, image, askedAbout ? { link: askedAbout } : {})];
    }
  } finally {
    const cardIds = results.flatMap((r) => r.cards.map((card) => card.id));
    // A link we could not read makes no card. The chat asks for the place name.
    status = cardIds.length === 0 && results.some((r) => r.ask) ? "ask" : "done";
    await finishMessage(message.id, cardIds, status);
  }

  return json({
    message: { ...message, status },
    unread: results.filter((r) => r.ask).length,
    cards: results.flatMap((r) => r.cards),
    duplicates: results.flatMap((r) => r.duplicates),
    usedFallback: results.some((r) => r.usedFallback),
  });
}
