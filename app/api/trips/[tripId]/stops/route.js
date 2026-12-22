// /api/trips/:tripId/stops  the organizer's changes to single stops on the plan.
//
// POST    adds something to the plan.
//           { member, kind, name, dayIndex, startMin, durationMin, location?, lat?, lng?, area?,
//             guests?, notes?, attachmentLink?, reserved? }
//               a custom event ("event"), a stay ("stay") or a flight or other travel ("flight").
//               `location` is words ("Haneda Airport"); it is looked up so the stop shows on the map.
//           { member, copyOf, dayIndex, startMin }
//               the same place again: a duplicate of the card `copyOf`.
// PATCH   edits a stop: { member, cardId, ...what changed }
//           dayIndex, startMin, durationMin   where it sits (the stops in its way move later)
//           notes, guests, attachmentLink, reserved
//           location                          its address: looked up again when it changed
//           name, kind, flight                only for an event, stay or flight (see lib/flights.js)
// DELETE  takes a stop off the plan: { member, cardId }
//           an event, stay, flight or duplicate is deleted; an idea goes back to "Not in the plan".
//
// These stops are never ideas: they do not show in the Activity Bank or the vote deck.
// Only the organizer may call these. Answers 409 with the reason when a change cannot work.

import { KINDS, formatTime, guestsOf, isPlanOnly, organizerOf } from "@/lib/cards";
import { createPlanEvent, duplicateCard, getTrip, listCards, noteChange, updateCard } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { flightDetails } from "@/lib/flights";
import { locateByAddress } from "@/lib/ideas";
import { listNames } from "@/lib/people";
import { checkOrganizer } from "@/lib/organizer";
import { countDays, dayDate, placeCard } from "@/lib/itinerary";
import { applyPlacement, applyRemove } from "@/lib/plan-changes";

const weekdayOf = (trip, dayIndex) => dayDate(trip.start_date, dayIndex).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

// The trip, the caller checked to be the organizer, and the body. Or a problem to answer with.
async function start(request, params) {
  const { tripId } = await params;
  const body = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return { stop: problem("Trip not found", 404) };
  const refused = await checkOrganizer(trip, body.member);
  if (refused) return { stop: refused };
  return { trip, body };
}

// A whole number of minutes in a sensible range, or null.
function minutes(value, lowest, highest) {
  const n = Number(value);
  return value !== null && value !== undefined && Number.isFinite(n) && n >= lowest && n <= highest ? Math.round(n) : null;
}

const validDay = (trip, value) => Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) < countDays(trip);

// Only names of people on the trip. Everyone (or nobody ticked) is saved as null, meaning "everyone".
function cleanGuests(trip, guests) {
  if (!Array.isArray(guests)) return null;
  const names = trip.members.filter((name) => guests.includes(name));
  return names.length === 0 || names.length === trip.members.length ? null : names;
}

// A link has to be a web address: "example.com/tickets" is one, "see Maya
// for tickets" is not. Returns the address, null for an empty box, or
// undefined for words that are not a link (the caller then says so, instead
// of quietly dropping them).
function cleanLink(link) {
  const text = String(link || "").trim();
  if (!text) return null;
  if (/\s/.test(text)) return undefined;
  const whole = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const address = new URL(whole);
    return address.hostname.includes(".") ? address.href : undefined;
  } catch {
    return undefined;
  }
}
const NOT_A_LINK = "That link does not look like a web address. Use one like example.com/tickets, or put the words in the description.";

// Turns "The Shard" into a street address and coordinates, so the stop shows on
// the map. When nothing is found the words stay, with no spot on the map.
async function locate(words, destination) {
  const text = String(words || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!text) return { address: null, lat: null, lng: null };
  return (await locateByAddress(text, destination)) || { address: text, lat: null, lng: null };
}

export async function POST(request, { params }) {
  const { trip, body, stop } = await start(request, params);
  if (stop) return stop;
  if (!validDay(trip, body.dayIndex)) return problem("Pick a day of the trip.");
  const dayIndex = Number(body.dayIndex);
  const startMin = minutes(body.startMin, 0, 1439);
  if (startMin === null) return problem("Pick a start time.");

  // The same place again.
  if (body.copyOf) {
    const cards = await listCards(trip.id);
    const original = cards.find((card) => card.id === body.copyOf);
    if (!original) return problem("That stop is no longer in the trip.", 404);
    // Check it can go there before making it (the place may be closed that day).
    const trial = { ...original, id: "new-copy", status: "idea", copy_of: original.id, reserved: false };
    const check = placeCard(trip, [...cards, trial], trial.id, { dayIndex, startMin });
    if (!check.ok) return problem(check.reason, 409);
    const copy = await duplicateCard(original, { dayIndex, startMin: check.start });
    const placed = await applyPlacement(trip, [...cards, { ...copy, likes: [], skips: [], feedback: {} }], copy.id, { dayIndex, startMin });
    await noteChange(trip.id, body.member, `added ${copy.name} again on ${weekdayOf(trip, dayIndex)} at ${formatTime(placed.start ?? startMin)}`);
    return json({ ok: true, card: copy, start: placed.start ?? check.start }, 201);
  }

  // A custom event, stay or flight.
  const kind = KINDS.includes(body.kind) && body.kind !== "idea" ? body.kind : "event";
  const name = String(body.name || "").trim().slice(0, 120);
  if (!name) return problem("Give it a title.");
  const longest = kind === "stay" ? countDays(trip) * 1440 : 24 * 60;
  const durationMin = minutes(body.durationMin, 5, longest);
  if (durationMin === null) return problem("The end needs to be after the start.");
  const link = cleanLink(body.attachmentLink);
  if (link === undefined) return problem(NOT_A_LINK);

  // Coordinates come along when the form was filled in from the trip's stay; otherwise look the place up.
  const hasPoint = Number.isFinite(Number(body.lat)) && Number.isFinite(Number(body.lng)) && body.lat !== null && body.lng !== null;
  const others = kind === "flight" ? await listCards(trip.id) : [];
  const journey = kind === "flight" ? await flightDetails(body.flight, others, dayIndex) : null;
  const place = journey || (hasPoint
    ? { address: String(body.location || "").trim() || null, lat: Number(body.lat), lng: Number(body.lng) }
    : await locate(body.location, trip.destination));

  const card = await createPlanEvent(trip.id, {
    kind, name, dayIndex, startMin, durationMin,
    address: place.address, area: String(body.area || "").trim() || null, lat: place.lat, lng: place.lng, flight: journey?.flight || null,
    guests: cleanGuests(trip, body.guests),
    notes: String(body.notes || "").trim() || null,
    attachmentLink: link,
    reserved: body.reserved === undefined ? undefined : Boolean(body.reserved),
    createdBy: body.member,
  });
  // The other stops that day make room for it.
  const cards = await listCards(trip.id);
  await applyPlacement(trip, cards, card.id, { dayIndex, startMin, durationMin });
  await noteChange(trip.id, body.member, `added ${name} on ${weekdayOf(trip, dayIndex)}`);
  return json({ ok: true, card, located: place.lat !== null }, 201);
}

export async function PATCH(request, { params }) {
  const { trip, body, stop } = await start(request, params);
  if (stop) return stop;
  const cards = await listCards(trip.id);
  const card = cards.find((c) => c.id === body.cardId);
  if (!card) return problem("That stop is no longer in the trip.", 404);

  // 1. The plain facts about the stop.
  const changes = {};
  if (body.notes !== undefined) changes.notes = String(body.notes || "").trim() || null;
  if (body.guests !== undefined) changes.guests = cleanGuests(trip, body.guests);
  if (body.attachmentLink !== undefined) {
    changes.attachment_link = cleanLink(body.attachmentLink);
    if (changes.attachment_link === undefined) return problem(NOT_A_LINK);
  }
  if (body.reserved !== undefined) changes.reserved = Boolean(body.reserved);
  if (isPlanOnly(card) && !card.copy_of) {
    if (body.name !== undefined && String(body.name).trim()) changes.name = String(body.name).trim().slice(0, 120);
    if (KINDS.includes(body.kind) && body.kind !== "idea") changes.kind = body.kind;
    // The location is looked up again only when its words changed.
    if (body.flight && (changes.kind || card.kind) === "flight") {
      const journey = await flightDetails(body.flight, cards, card.day_index);
      if (journey) Object.assign(changes, { ...journey, verified: journey.lat !== null });
    } else if (body.location !== undefined && String(body.location || "").trim() !== (card.address || "")) {
      const place = await locate(body.location, trip.destination);
      Object.assign(changes, { address: place.address, lat: place.lat, lng: place.lng, verified: place.lat !== null });
    }
  }

  // An idea keeps its name, but its address can be put right. Typing one that
  // cannot be found changes nothing, so a good spot is never lost to a typo.
  if (!isPlanOnly(card) && body.location !== undefined) {
    const typed = String(body.location || "").trim();
    if (typed && typed !== (card.address || "")) {
      const place = await locateByAddress(typed, trip.destination);
      if (!place) return problem("That address was not found. Try the street and number, or a landmark next to it.", 404);
      Object.assign(changes, place);
    }
  }

  // 2. Where it sits: day, start and length. The stops in its way move later.
  const wantsPlace = body.dayIndex !== undefined || body.startMin !== undefined || body.durationMin !== undefined;
  let placed = null;
  if (wantsPlace) {
    const dayIndex = body.dayIndex !== undefined ? Number(body.dayIndex) : card.day_index;
    if (!validDay(trip, dayIndex)) return problem("Pick a day of the trip.");
    const startMin = body.startMin !== undefined ? minutes(body.startMin, 0, 1439) : card.start_min;
    if (startMin === null) return problem("Pick a start time.");
    const longest = (changes.kind || card.kind) === "stay" ? countDays(trip) * 1440 : 24 * 60;
    const durationMin = body.durationMin !== undefined ? minutes(body.durationMin, 5, longest) : card.duration_min;
    if (durationMin === null) return problem("The end needs to be after the start.");
    const moved = card.status !== "scheduled" || dayIndex !== card.day_index || startMin !== card.start_min || durationMin !== card.duration_min;
    if (moved) {
      const now = cards.map((c) => (c.id === card.id ? { ...c, ...changes } : c));
      placed = await applyPlacement(trip, now, card.id, { dayIndex, startMin, durationMin });
      if (!placed.ok) return problem(placed.reason, 409);
    }
  }
  if (Object.keys(changes).length > 0) await updateCard(card.id, changes);

  // 3. Tell the others.
  const name = changes.name || card.name;
  let what = `edited ${name}`;
  // Changing who is going hides or shows the stop for people, so it is said out loud.
  if (changes.guests !== undefined) {
    const [was, is] = [guestsOf(card, trip), guestsOf({ guests: changes.guests }, trip)];
    const left = was.filter((person) => !is.includes(person));
    const joined = is.filter((person) => !was.includes(person));
    if (left.length > 0) what = `took ${listNames(left)} off ${name}`;
    else if (joined.length > 0) what = `added ${listNames(joined)} to ${name}`;
  }
  if (placed) what = `moved ${name} to ${weekdayOf(trip, Number(body.dayIndex ?? card.day_index))} at ${formatTime(placed.start)}`;
  else if (changes.reserved === true && !card.reserved) what = `locked ${name} as a reservation`;
  else if (changes.reserved === false && card.reserved) what = `unlocked ${name}`;
  await noteChange(trip.id, body.member, what);
  return json({ ok: true, start: placed?.start ?? card.start_min });
}

export async function DELETE(request, { params }) {
  const { trip, body, stop } = await start(request, params);
  if (stop) return stop;
  const cards = await listCards(trip.id);
  const card = cards.find((c) => c.id === body.cardId);
  if (!card) return problem("That stop is no longer in the trip.", 404);
  const removed = await applyRemove(trip, cards, card.id);
  if (!removed.ok) return problem(removed.reason, 409);
  await noteChange(trip.id, body.member, removed.deleted ? `deleted ${card.name}` : `took ${card.name} out of the plan`);
  return json({ ok: true, deleted: removed.deleted });
}
