// POST /api/trips/:tripId/import  reads part of an exported WhatsApp chat.
//
// Body, one of:
//   { messages: [{ sender, text, key }] }   up to 60 messages, in order.
//       Messages this trip has read before are skipped (by their key).
//   { answer: { sender, link, name } }      the organizer says what a link
//       we could not read is; the card keeps the link as its source.

import { organizerOf } from "@/lib/cards";
import { addMembers, getTrip, markImportKeys, seenImportKeys } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkOrganizer } from "@/lib/organizer";
import { createCardsFromChat, createCardsFromMessage } from "@/lib/ideas";

export const maxDuration = 180; // the photos are looked up after the answer is sent

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  let trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  // Reading a chat adds people and cards, so it is the organizer's to do.
  const refused = await checkOrganizer(trip, organizerOf(trip), "import a chat");
  if (refused) return refused;

  if (body.answer) {
    const sender = String(body.answer.sender || trip.members[0]);
    const name = String(body.answer.name || "").trim();
    const link = String(body.answer.link || "");
    if (!name) return problem("Type what the place is called.");
    const result = await createCardsFromMessage(tripId, sender, name, null, { link, sourceKind: "whatsapp" });
    return json({ cards: result.cards, duplicates: result.duplicates });
  }

  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .slice(0, 60)
    .map((m) => ({ sender: String(m.sender || "").trim(), text: String(m.text || "").trim(), key: String(m.key || "") }))
    .filter((m) => m.sender && m.text && m.key);
  if (messages.length === 0) return json({ read: 0, skipped: 0, cards: [], unread: [] });

  // Only read what is new since the last import.
  const seen = await seenImportKeys(tripId, messages.map((m) => m.key));
  const fresh = messages.filter((m) => !seen.has(m.key));
  if (fresh.length === 0) return json({ read: 0, skipped: messages.length, cards: [], unread: [] });

  // Someone new in the group chat joins the trip.
  trip = await addMembers(trip, fresh.map((m) => m.sender));

  let result;
  try {
    result = await createCardsFromChat(tripId, fresh);
  } catch (error) {
    console.warn("Could not read this part of the chat:", error.message);
    return problem("This part of the chat could not be read. Try again.", 502);
  }
  await markImportKeys(tripId, fresh.map((m) => m.key));

  return json({
    read: fresh.length,
    skipped: messages.length - fresh.length,
    cards: result.cards,
    unread: result.unread,
  });
}
