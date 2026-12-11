// Everything that reads or writes the database lives in this file.
// It runs on the server only, so the service key never reaches a browser.

import { createClient } from "@supabase/supabase-js";

let client;
function db() {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_KEY are not set");
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

// Supabase returns { data, error }. This turns an error into a thrown Error.
function unwrap({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// A short random id for trip links, e.g. "k3v9x2mq7a".
export function newId(length = 10) {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  let id = "";
  for (let i = 0; i < length; i++) id += letters[Math.floor(Math.random() * letters.length)];
  return id;
}

// ---------- trips ----------

export async function createTrip({ id, name, destination, startDate, endDate, members }) {
  const row = {
    id: id || newId(),
    name,
    destination,
    start_date: startDate,
    end_date: endDate,
    members,
    organizer: members[0], // the person who made the trip runs it
    share_id: newId(12),
  };
  return unwrap(await db().from("trips").insert(row).select().single());
}

export async function getTrip(tripId) {
  return unwrap(await db().from("trips").select().eq("id", tripId).maybeSingle());
}

// Adds people to a trip, e.g. someone new who wrote in the group chat.
export async function addMembers(trip, names) {
  const members = [...new Set([...trip.members, ...names])].slice(0, 20);
  if (members.length === trip.members.length) return trip;
  return unwrap(await db().from("trips").update({ members }).eq("id", trip.id).select().single());
}

export async function getTripByShareId(shareId) {
  return unwrap(await db().from("trips").select().eq("share_id", shareId).maybeSingle());
}

// ---------- cards ----------

// All cards of a trip, each with `likes` and `skips`: lists of member names.
export async function listCards(tripId) {
  const cards = unwrap(
    await db().from("cards").select("*, votes(member, liked)").eq("trip_id", tripId).order("created_at")
  );
  return cards.map(({ votes, ...card }) => ({
    ...card,
    likes: votes.filter((v) => v.liked).map((v) => v.member),
    skips: votes.filter((v) => !v.liked).map((v) => v.member),
  }));
}

export async function insertCards(rows) {
  if (rows.length === 0) return [];
  return unwrap(await db().from("cards").insert(rows).select());
}

export async function updateCard(cardId, changes) {
  return unwrap(await db().from("cards").update(changes).eq("id", cardId).select().single());
}

export async function deleteCard(cardId) {
  unwrap(await db().from("cards").delete().eq("id", cardId));
}

// ---------- votes ----------

// One vote per member per card. Voting again replaces the earlier vote.
export async function setVote(cardId, member, liked) {
  unwrap(await db().from("votes").upsert({ card_id: cardId, member, liked }));
}

export async function clearVote(cardId, member) {
  unwrap(await db().from("votes").delete().eq("card_id", cardId).eq("member", member));
}

// ---------- chat messages ----------

const MESSAGE_FIELDS = "id, trip_id, sender, text, has_image, status, card_ids, created_at";

// The latest messages, oldest first. Pasted screenshots are left out here
// (they are large) and served one at a time by getMessageImage.
export async function listMessages(tripId, limit = 80) {
  const rows = unwrap(
    await db()
      .from("messages")
      .select(MESSAGE_FIELDS)
      .eq("trip_id", tripId)
      .order("created_at", { ascending: false })
      .limit(limit)
  );
  return rows.reverse();
}

export async function insertMessage({ tripId, sender, text, image }) {
  return unwrap(
    await db()
      .from("messages")
      .insert({ trip_id: tripId, sender, text, image: image || null })
      .select(MESSAGE_FIELDS)
      .single()
  );
}

// status is "done", or "ask" when the message was a link we could not read
// and the chat should ask what the place is called.
export async function finishMessage(messageId, cardIds, status = "done") {
  unwrap(await db().from("messages").update({ status, card_ids: cardIds }).eq("id", messageId));
}

// The link this person was just asked about, if their last message was a
// link we could not read. Their next message is taken as the answer.
export async function linkWaitingForName(tripId, sender) {
  const rows = unwrap(
    await db()
      .from("messages")
      .select("text, status")
      .eq("trip_id", tripId)
      .eq("sender", sender)
      .order("created_at", { ascending: false })
      .limit(1)
  );
  if (rows[0]?.status !== "ask") return null;
  return /https?:\/\/\S+/.exec(rows[0].text || "")?.[0] || null;
}

export async function getMessageImage(messageId) {
  const row = unwrap(await db().from("messages").select("image").eq("id", messageId).maybeSingle());
  return row?.image || null;
}

// ---------- WhatsApp imports ----------

// Of these message fingerprints, the ones this trip has read before.
export async function seenImportKeys(tripId, keys) {
  if (keys.length === 0) return new Set();
  const rows = unwrap(await db().from("chat_imports").select("key").eq("trip_id", tripId).in("key", keys));
  return new Set(rows.map((row) => row.key));
}

export async function markImportKeys(tripId, keys) {
  if (keys.length === 0) return;
  const rows = keys.map((key) => ({ trip_id: tripId, key }));
  unwrap(await db().from("chat_imports").upsert(rows, { ignoreDuplicates: true }));
}

// ---------- itinerary ----------

// Saves a generated itinerary onto the cards: scheduled cards get their day
// and time, the rest go back to being ideas with the reason they were left out.
export async function saveItinerary(tripId, plan) {
  const updates = [];
  for (const day of plan.days) {
    for (const stop of day.stops) {
      updates.push(
        db().from("cards")
          .update({ status: "scheduled", day_index: day.index, start_min: stop.start, travel_min: stop.travel, plan_note: null, pinned_min: null })
          .eq("id", stop.cardId)
      );
    }
  }
  for (const left of plan.leftover) {
    updates.push(
      db().from("cards")
        .update({ status: "idea", day_index: null, start_min: null, travel_min: null, plan_note: left.reason, pinned_min: null })
        .eq("id", left.cardId)
    );
  }
  (await Promise.all(updates)).forEach(unwrap);
  unwrap(await db().from("trips").update({ planned_at: new Date().toISOString() }).eq("id", tripId));
}

// Notes the latest change to the plan and who made it ("Maya" + "moved Senso-ji
// to Friday"). Everyone looking at the trip is shown it.
export async function noteChange(tripId, member, text) {
  const change = { id: newId(8), member: member || "Someone", text, at: new Date().toISOString() };
  unwrap(await db().from("trips").update({ last_change: change }).eq("id", tripId));
}

// Makes a fresh copy of a trip (its cards, votes and chat) under a new id and
// returns the new trip. Used for the private demo copies. Returns null when
// the trip to copy does not exist.
export async function copyTrip(fromId) {
  const from = await getTrip(fromId);
  if (!from) return null;
  const trip = unwrap(await db().from("trips").insert({
    id: newId(), name: from.name, destination: from.destination, start_date: from.start_date, end_date: from.end_date,
    members: from.members, organizer: from.organizer, day_start: from.day_start, day_end: from.day_end, share_id: newId(12),
  }).select().single());

  const oldCards = unwrap(await db().from("cards").select("*").eq("trip_id", fromId).order("created_at"));
  if (oldCards.length === 0) return trip;
  const newCards = unwrap(await db().from("cards").insert(oldCards.map(({ id, ...card }) => ({ ...card, trip_id: trip.id }))).select("id, name"));
  // A trip never has two cards with the same name, so the name matches each old card to its copy.
  const copyOf = Object.fromEntries(newCards.map((card) => [card.name, card.id]));
  const newIdOf = Object.fromEntries(oldCards.map((card) => [card.id, copyOf[card.name]]));

  const votes = unwrap(await db().from("votes").select("*").in("card_id", oldCards.map((card) => card.id)));
  if (votes.length > 0) unwrap(await db().from("votes").insert(votes.map((vote) => ({ card_id: newIdOf[vote.card_id], member: vote.member, liked: vote.liked }))));

  const messages = unwrap(await db().from("messages").select("sender, text, image, status, card_ids, created_at").eq("trip_id", fromId));
  if (messages.length > 0) {
    unwrap(await db().from("messages").insert(messages.map((message) => ({ ...message, trip_id: trip.id, card_ids: (message.card_ids || []).map((id) => newIdOf[id]).filter(Boolean) }))));
  }
  return trip;
}

// Replaces the trip's list of suggested changes (see the suggest route).
export async function saveSuggestions(tripId, suggestions) {
  unwrap(await db().from("trips").update({ suggestions }).eq("id", tripId));
}

// Saves the new times of one or more days after a stop was moved, and
// optionally sends one card back to the bank.
// `pin` is { cardId, minute }: the moved stop remembers that time (a drag on
// the calendar), or forgets its old one when minute is null.
export async function saveMove(days, bankCardId, pin = null) {
  const updates = [];
  for (const day of days) {
    for (const stop of day.stops) {
      updates.push(
        db().from("cards")
          .update({ status: "scheduled", day_index: day.index, start_min: stop.start, travel_min: stop.travel, plan_note: null })
          .eq("id", stop.cardId)
      );
    }
  }
  if (bankCardId) {
    updates.push(
      db().from("cards")
        .update({ status: "idea", day_index: null, start_min: null, travel_min: null, plan_note: "Taken out of the plan" })
        .eq("id", bankCardId)
    );
  }
  (await Promise.all(updates)).forEach(unwrap);
  if (pin) unwrap(await db().from("cards").update({ pinned_min: pin.minute }).eq("id", pin.cardId));
}
