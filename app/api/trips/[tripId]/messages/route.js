// POST /api/trips/:tripId/messages  a chat message from the app's chat panel.
// Body: { sender, text, image?, bulk? }
// With bulk: true, every line of text is treated as its own idea.

import { finishMessage, getTrip, insertMessage, linkWaitingForName } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";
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
  const refused = await checkMember(trip, sender);
  if (refused) return refused;
  if (!text && !image) return problem("Write a message or paste a screenshot.");
  if (image && !/^data:image\/(jpeg|png|webp|gif);base64,/.test(image)) return problem("That kind of image cannot be read. Try a screenshot, a JPG or a PNG.");
  if (image && image.length > 3_000_000) return problem("That image is too large.");

  // If we just asked this person what a link was, this message is the answer,
  // and the card it makes keeps that link as its source.
  const askedAbout = body.bulk ? null : await linkWaitingForName(tripId, sender);

  // Save the message straight away so everyone sees it while it is being read.
  const message = await insertMessage({ tripId, sender, text, image });

  let results = [];
  let lines = [text];
  let status = "done";
  try {
    if (body.bulk) {
      lines = text.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 12);
      results = await Promise.all(
        lines.map((line) => createCardsFromMessage(tripId, sender, line, null, { sourceKind: "bulk" }))
      );
    } else {
      results = [await createCardsFromMessage(tripId, sender, text, image, askedAbout ? { link: askedAbout } : {})];
    }
  } finally {
    const cardIds = results.flatMap((r) => r.cards.map((card) => card.id));
    // When no card was made the chat says why, and asks (see NO_CARD in
    // components/Chat.js). "ask" is a link: the next message names it.
    const ask = cardIds.length === 0 ? results.find((r) => r.ask)?.ask : null;
    if (ask) status = ask === "link" ? "ask" : `ask_${ask}`;
    // A place the bank already had: point at its card.
    const already = results.flatMap((r) => r.already);
    if (!ask && cardIds.length === 0 && already.length > 0) status = "already";
    await finishMessage(message.id, status === "already" ? already : cardIds, status);
  }

  return json({
    message: { ...message, status },
    unread: results.map((r, i) => ({ line: lines[i], ask: r.ask })).filter((one) => one.ask), // the lines that made no card, and why
    cards: results.flatMap((r) => r.cards),
    duplicates: results.flatMap((r) => r.duplicates),
    usedFallback: results.some((r) => r.usedFallback),
  });
}
