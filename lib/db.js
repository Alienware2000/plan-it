// Everything that reads or writes the database lives in this file.
// It runs on the server only, so the service key never reaches a browser.

import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { isIdea } from "./cards.js";
import { findLinks, fullLink } from "./links.js";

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

// `ownerAccount` is the id of the signed-in organizer's account, when there
// is one. A trip made without signing in has none and works just the same.
export async function createTrip({ id, name, destination, startDate, endDate, members, ownerAccount = null }) {
  const row = {
    id: id || newId(),
    name,
    destination,
    start_date: startDate,
    end_date: endDate,
    members,
    organizer: members[0], // the person who made the trip runs it
    share_id: newId(12),
    owner_account: ownerAccount,
  };
  return unwrap(await db().from("trips").insert(row).select().single());
}

// Changes any fields of a trip row and returns the trip as saved.
export async function updateTrip(tripId, changes) {
  return unwrap(await db().from("trips").update(changes).eq("id", tripId).select().single());
}

// "Save to my trips": the trip now belongs to this account.
export async function setTripOwner(tripId, accountId) {
  return updateTrip(tripId, { owner_account: accountId });
}

export async function getTrip(tripId) {
  return unwrap(await db().from("trips").select().eq("id", tripId).maybeSingle());
}

// Adds people to a trip, e.g. someone new who wrote in the group chat.
export async function addMembers(trip, names) {
  if (names.every((name) => trip.members.includes(name))) return trip;
  // The database does the adding, so friends who join at the same moment do
  // not erase each other (see the "together" migration).
  unwrap(await db().rpc("add_members", { trip: trip.id, names }));
  return getTrip(trip.id);
}

// ---------- the organizer's private key (see lib/organizer.js) ----------

// { key, active }, or null for a trip that has none.
export async function getOrganizerKey(tripId) {
  return unwrap(await db().from("organizer_keys").select("key, active").eq("trip_id", tripId).maybeSingle());
}

// Saves a trip's key, in place of the one it had.
export async function saveOrganizerKey(tripId, key) {
  unwrap(await db().from("organizer_keys").upsert({ trip_id: tripId, key, active: true }));
}

// The organizer of an older trip used their private link: the trip is locked from now on.
export async function activateOrganizerKey(tripId) {
  unwrap(await db().from("organizer_keys").update({ active: true }).eq("trip_id", tripId));
}

export async function getTripByShareId(shareId) {
  return unwrap(await db().from("trips").select().eq("share_id", shareId).maybeSingle());
}

// Every trip an account organizes, newest first, each with the numbers the
// "Your trips" page shows:
//
//   trip.photo    a photo for the trip (its most liked idea that has one), or null
//   trip.summary  {
//     members      how many people were invited
//     joined       how many of them have opened the link and picked their name
//     voted        how many have voted on at least one idea
//     ideas        ideas in the Activity Bank
//     likes, passes  all the votes so far, counted
//     stops        stops on the plan (events, stays and flights included)
//     planned      true once the plan has been made
//     suggestions  suggested changes waiting for the organizer
//     enjoyed      the "Enjoyed?" answers so far: { yes, mid, no, again, total }
//   }
export async function listOwnerTrips(accountId) {
  const trips = unwrap(await db().from("trips").select().eq("owner_account", accountId).order("created_at", { ascending: false }));
  if (trips.length === 0) return [];
  const ids = trips.map((trip) => trip.id);
  const [cards, activity] = await Promise.all([
    db().from("cards").select("id, trip_id, kind, copy_of, status, image_url, votes(member, liked), stop_feedback(member, answer)").in("trip_id", ids).order("created_at").then(unwrap),
    db().from("member_activity").select("trip_id, member").in("trip_id", ids).then(unwrap),
  ]);

  return trips.map((trip) => {
    const mine = cards.filter((card) => card.trip_id === trip.id);
    const ideas = mine.filter(isIdea);
    const votes = ideas.flatMap((card) => card.votes);
    const enjoyed = { yes: 0, mid: 0, no: 0, again: 0, total: 0 };
    for (const card of mine) for (const row of card.stop_feedback) { enjoyed[row.answer] += 1; enjoyed.total += 1; }
    const byLikes = [...ideas].sort((a, b) => b.votes.filter((v) => v.liked).length - a.votes.filter((v) => v.liked).length);
    return {
      ...trip,
      photo: byLikes.find((card) => card.image_url)?.image_url || null,
      summary: {
        members: trip.members.length,
        joined: trip.members.filter((name) => activity.some((row) => row.trip_id === trip.id && row.member === name)).length,
        voted: trip.members.filter((name) => votes.some((vote) => vote.member === name)).length,
        ideas: ideas.length,
        likes: votes.filter((vote) => vote.liked).length,
        passes: votes.filter((vote) => !vote.liked).length,
        stops: mine.filter((card) => card.status === "scheduled").length,
        planned: Boolean(trip.planned_at),
        suggestions: (trip.suggestions || []).length,
        enjoyed,
      },
    };
  });
}

// ---------- legs: how the group travels between two stops ----------

// Saves the travel mode the organizer chose for one pair of stops and returns
// the trip's legs as saved. `mode` is "walk", "transit", "drive" or "bike";
// null forgets the choice, so the app guesses from the distance again.
// (The key and the minutes come from lib/travel.js: legKey, legBetween.)
export async function setLeg(trip, fromCardId, toCardId, mode) {
  const legs = { ...(trip.legs || {}) };
  const key = `${fromCardId}>${toCardId}`;
  if (mode) legs[key] = mode;
  else delete legs[key];
  await updateTrip(trip.id, { legs });
  return legs;
}

// ---------- cards ----------

// All cards of a trip, each with:
//   likes, skips  lists of member names
//   feedback      the "Enjoyed?" answers: { "Maya": "yes", "Jordan": "again" }
// This is everything on the trip: ideas, and also the custom events, stays,
// flights and duplicates that only live on the plan. For the Activity Bank
// and the vote deck use listIdeas, which leaves those out.
export async function listCards(tripId) {
  const cards = unwrap(
    await db().from("cards").select("*, votes(member, liked), stop_feedback(member, answer)").eq("trip_id", tripId).order("created_at")
  );
  return cards.map(({ votes, stop_feedback, ...card }) => ({
    ...card,
    likes: votes.filter((v) => v.liked).map((v) => v.member),
    skips: votes.filter((v) => !v.liked).map((v) => v.member),
    feedback: Object.fromEntries(stop_feedback.map((row) => [row.member, row.answer])),
  }));
}

// Only the ideas: what the Activity Bank and the vote deck show, and what
// the planner ranks by votes. No custom events, stays, flights or duplicates.
export async function listIdeas(tripId) {
  return (await listCards(tripId)).filter(isIdea);
}

export async function getCard(cardId) {
  return unwrap(await db().from("cards").select().eq("id", cardId).maybeSingle());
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

// Puts the same place on the plan a second time ("Cafe Nata on Monday too").
// The copy is its own stop at the given day and time. It remembers which idea
// it came from (copy_of), so it never shows up in the bank or the vote deck,
// and taking it off the plan deletes it. Returns the new card.
//   card   the card to copy (an idea, or another copy of it)
//   place  { dayIndex, startMin }
export async function duplicateCard(card, { dayIndex, startMin }) {
  const row = {
    trip_id: card.trip_id,
    name: card.name, note: card.note, address: card.address, area: card.area, lat: card.lat, lng: card.lng,
    category: card.category, budget: card.budget, duration_min: card.duration_min, hours: card.hours,
    suggested_by: card.suggested_by, source_link: card.source_link, source_kind: card.source_kind,
    verified: card.verified, image_url: card.image_url, image_page: card.image_page,
    kind: card.kind || "idea",
    copy_of: card.copy_of || card.id,
    notes: card.notes, guests: card.guests, attachment_link: card.attachment_link,
    status: "scheduled", day_index: dayIndex, start_min: startMin, pinned_min: startMin, travel_min: 0,
  };
  return unwrap(await db().from("cards").insert(row).select().single());
}

// Adds something the organizer typed in themselves: an event, a stay or a
// flight. It goes straight onto the plan and is never an idea to vote on.
//   kind         "event", "stay" or "flight"
//   name         its title, e.g. "Flight to London"
//   dayIndex     the trip day it starts on (0 = first day)
//   startMin     start time, minutes after midnight
//   durationMin  how long it runs. A stay over several nights is simply long:
//                see spanMinutes in lib/cards.js.
//   address, lat, lng   where it is, when known (it shows on the map if so)
//   flight       for a flight or train: where it leaves and lands (lib/flights.js)
//   guests       member names, or null for everyone
//   notes        the description
//   attachmentLink  a booking or ticket link
//   reserved     true locks it in place. Flights are locked unless told otherwise.
//   createdBy    the member who added it
// Returns the new card.
export async function createPlanEvent(tripId, { kind = "event", name, dayIndex, startMin, durationMin = 60, address = null, area = null, lat = null, lng = null, guests = null, notes = null, attachmentLink = null, reserved, createdBy = null, imageUrl = null, flight = null }) {
  const row = {
    trip_id: tripId,
    kind,
    name,
    address, area, lat, lng, flight,
    category: "other",
    duration_min: durationMin,
    suggested_by: createdBy,
    source_kind: "plan",
    verified: lat != null && lng != null,
    image_url: imageUrl,
    notes, guests, attachment_link: attachmentLink,
    reserved: reserved === undefined ? kind === "flight" : Boolean(reserved),
    status: "scheduled", day_index: dayIndex, start_min: startMin, pinned_min: startMin, travel_min: 0,
  };
  return unwrap(await db().from("cards").insert(row).select().single());
}

// ---------- "Enjoyed?" ----------

// One answer per member per stop: "yes", "mid", "no" or "again".
// Answering again replaces the earlier answer; null takes it back.
export async function setFeedback(cardId, member, answer) {
  if (answer === null || answer === undefined) {
    unwrap(await db().from("stop_feedback").delete().eq("card_id", cardId).eq("member", member));
  } else {
    unwrap(await db().from("stop_feedback").upsert({ card_id: cardId, member, answer }));
  }
}

// ---------- who has done what ----------

// Notes that a member has the trip open right now. The first call for a
// member is when they "joined". `seen` says what they are looking at:
//   { plan: true }  they are on the Plan tab
//   { chat: true }  they have the group chat open (this is what "Seen by" uses)
export async function touchActivity(tripId, member, seen = {}) {
  const now = new Date().toISOString();
  const row = { trip_id: tripId, member, last_seen_at: now };
  if (seen.plan) row.plan_seen_at = now;
  if (seen.chat) row.chat_read_at = now;
  // Only the fields given are changed, so joined_at keeps the first visit.
  unwrap(await db().from("member_activity").upsert(row));
}

// What each member has done, by name:
//   { "Maya": { joined_at, last_seen_at, plan_seen_at, chat_read_at } }
// A member who is not in the result has not opened the trip yet.
export async function listActivity(tripId) {
  const rows = unwrap(await db().from("member_activity").select("member, joined_at, last_seen_at, plan_seen_at, chat_read_at").eq("trip_id", tripId));
  return Object.fromEntries(rows.map(({ member, ...times }) => [member, times]));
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

const MESSAGE_FIELDS = "id, trip_id, sender, text, has_image, status, card_ids, kind, created_at";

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

// Posts a summary of the plan into the group chat (Export, "Group chat").
// It is saved as a "plan_update" message, which the chat shows as a card.
// `text` is the day-by-day summary, with the share link in it.
export async function insertPlanUpdate({ tripId, sender, text }) {
  return unwrap(
    await db()
      .from("messages")
      .insert({ trip_id: tripId, sender, text, kind: "plan_update", status: "done" })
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
  const link = findLinks(rows[0].text)[0];
  return link ? fullLink(link) : null;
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
// A stop marked `fixed` (a reservation, custom event, stay, flight or
// duplicate) was left where it is: only its travel time is saved again.
export async function saveItinerary(tripId, plan) {
  const updates = [];
  for (const day of plan.days) {
    for (const stop of day.stops) {
      const changes = stop.fixed
        ? { travel_min: stop.travel }
        : { status: "scheduled", day_index: day.index, start_min: stop.start, travel_min: stop.travel, plan_note: null, pinned_min: null };
      updates.push(db().from("cards").update(changes).eq("id", stop.cardId));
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

// Makes a fresh copy of a trip (its cards, votes, chat, chosen travel modes
// and "Enjoyed?" answers) under a new id and returns the new trip. Used for
// the private demo copies. Returns null when the trip to copy does not exist.
export async function copyTrip(fromId) {
  const from = await getTrip(fromId);
  if (!from) return null;

  const oldCards = unwrap(await db().from("cards").select("*").eq("trip_id", fromId).order("created_at"));
  // Every card gets its new id up front, so anything that points at a card
  // (a duplicate's copy_of, a vote, a leg, a chat message) can be re-pointed.
  const newIdOf = Object.fromEntries(oldCards.map((card) => [card.id, randomUUID()]));
  const legs = {};
  for (const [key, mode] of Object.entries(from.legs || {})) {
    const [a, b] = key.split(">");
    if (newIdOf[a] && newIdOf[b]) legs[`${newIdOf[a]}>${newIdOf[b]}`] = mode;
  }

  const trip = unwrap(await db().from("trips").insert({
    id: newId(), name: from.name, destination: from.destination, start_date: from.start_date, end_date: from.end_date,
    members: from.members, organizer: from.organizer, day_start: from.day_start, day_end: from.day_end, share_id: newId(12),
    planned_at: from.planned_at, legs,
  }).select().single());
  if (oldCards.length === 0) return trip;

  unwrap(await db().from("cards").insert(oldCards.map((card) => ({
    ...card, id: newIdOf[card.id], trip_id: trip.id, copy_of: card.copy_of ? newIdOf[card.copy_of] || null : null,
  }))));

  const oldIds = oldCards.map((card) => card.id);
  const votes = unwrap(await db().from("votes").select("*").in("card_id", oldIds));
  if (votes.length > 0) unwrap(await db().from("votes").insert(votes.map((vote) => ({ card_id: newIdOf[vote.card_id], member: vote.member, liked: vote.liked }))));

  // Friends whose votes came along have clearly opened the trip, so the People
  // view counts them as joined (a little while ago, one after the other).
  const voters = [...new Set(votes.map((vote) => vote.member))].filter((name) => name !== from.organizer);
  if (voters.length > 0) {
    unwrap(await db().from("member_activity").insert(voters.map((member, i) => {
      const seen = new Date(Date.now() - (i + 1) * 50 * 60_000).toISOString();
      return { trip_id: trip.id, member, joined_at: seen, last_seen_at: seen, chat_read_at: i === 0 ? seen : null };
    })));
  }

  const feedback = unwrap(await db().from("stop_feedback").select("*").in("card_id", oldIds));
  if (feedback.length > 0) unwrap(await db().from("stop_feedback").insert(feedback.map((row) => ({ card_id: newIdOf[row.card_id], member: row.member, answer: row.answer }))));

  const messages = unwrap(await db().from("messages").select("sender, text, image, status, card_ids, kind, created_at").eq("trip_id", fromId));
  if (messages.length > 0) {
    unwrap(await db().from("messages").insert(messages.map((message) => ({ ...message, trip_id: trip.id, card_ids: (message.card_ids || []).map((id) => newIdOf[id]).filter(Boolean) }))));
  }
  return trip;
}

// The trip's list of suggested changes (see the suggest route). The database
// adds and removes, so two people suggesting at once do not erase each other.
export async function addSuggestion(tripId, suggestion) {
  unwrap(await db().rpc("add_suggestion", { trip: tripId, suggestion }));
}

// Takes away one suggestion by its id, or every one about a card, or both.
export async function dropSuggestions(tripId, { id = null, cardId = null }) {
  unwrap(await db().rpc("drop_suggestions", { trip: tripId, suggestion_id: id, card_id: cardId }));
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

// ---------- organizer accounts ----------
// Friends never need an account. These are only for an organizer who wants
// all their trips in one place. Passwords are hashed before they get here
// (see lib/passwords.js); lib/auth.js is what the routes and pages call.

// Emails are saved in lower case with no spaces around them.
const tidyEmail = (email) => String(email || "").trim().toLowerCase();

// Makes an account and returns it. `passwordHash` is empty for someone who
// signed in with Google; `googleSub` is Google's id for them.
// Throws "That email already has an account." when the email is taken.
export async function createAccount({ email, name, passwordHash = null, googleSub = null }) {
  const { data, error } = await db().from("accounts")
    .insert({ email: tidyEmail(email), name: String(name || "").trim(), password_hash: passwordHash, google_sub: googleSub })
    .select().single();
  if (error?.code === "23505") throw new Error("That email already has an account.");
  return unwrap({ data, error });
}

// These three return the whole account row (with password_hash), or null.
// Never send one to the browser as it is: use publicAccount in lib/auth.js.
export async function getAccountByEmail(email) {
  return unwrap(await db().from("accounts").select().eq("email", tidyEmail(email)).maybeSingle());
}

export async function getAccountById(accountId) {
  return unwrap(await db().from("accounts").select().eq("id", accountId).maybeSingle());
}

export async function getAccountByGoogleSub(googleSub) {
  return unwrap(await db().from("accounts").select().eq("google_sub", googleSub).maybeSingle());
}

// Changes an account, e.g. { google_sub } when someone with a password also signs in with Google.
export async function updateAccount(accountId, changes) {
  return unwrap(await db().from("accounts").update(changes).eq("id", accountId).select().single());
}

// ---------- sessions (who is signed in) ----------
// A signed-in browser holds a random token in a cookie. Only its hash is
// saved, so reading this table does not let anyone sign in as someone else.

export async function createSessionRow(tokenHash, accountId, expiresAt) {
  unwrap(await db().from("sessions").insert({ token_hash: tokenHash, account_id: accountId, expires_at: expiresAt }));
}

// The account a session token belongs to, or null when there is no such
// session or it has run out.
export async function getSessionAccount(tokenHash) {
  const row = unwrap(await db().from("sessions").select("expires_at, accounts(*)").eq("token_hash", tokenHash).maybeSingle());
  if (!row || new Date(row.expires_at) < new Date()) return null;
  return row.accounts || null;
}

export async function deleteSessionRow(tokenHash) {
  unwrap(await db().from("sessions").delete().eq("token_hash", tokenHash));
}
