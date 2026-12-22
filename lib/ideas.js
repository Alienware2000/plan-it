// The single door every idea comes through.
// The chat panel, bulk paste and the public API all call createCardsFromMessage.
// A WhatsApp export goes through createCardsFromChat, which reads many
// messages at once and then saves them the same way.

import { after } from "next/server";
import { CATEGORIES, normalizeName, timeToMinutes } from "./cards";
import { getTrip, insertCards, listIdeas, updateCard } from "./db";
import { describeLinks } from "./link-preview";
import { findLinks, fullLink, linkSource, withoutLinks } from "./links";
import { extractPlaces, extractPlacesFromChat } from "./llm";
import { findPhoto } from "./photos";
import { findPlace, findPlaceFree, placesIsConfigured } from "./places";

// Turns one message into Activity Cards and saves them.
//
//   tripId    the trip the message belongs to
//   sender    the member who sent it
//   text      what they wrote or pasted (may contain links)
//   imageUrl  optional screenshot, as a data URL
//   details   optional facts the sender already knows:
//             { name, location, budget, link, sourceKind }
//
// Returns { cards, duplicates, usedFallback, ask, already }:
//   cards         the new cards, as saved
//   duplicates    names that were already in the bank, so no card was made
//   usedFallback  true when the model could not be used and the card was
//                 made from the raw text instead
//   ask           when no card was made and the chat should say something:
//                 "link" or "image" (nothing in it names a place), "unclear"
//                 (a place, but which one?), "elsewhere" (too far away)
//   already       ids of the cards that were in the bank before
export async function createCardsFromMessage(tripId, sender, text, imageUrl, details = {}) {
  const trip = await getTrip(tripId);
  if (!trip) throw new Error("Trip not found");

  const typedLinks = findLinks(text).map(fullLink);
  const links = [...typedLinks];
  if (details.link && !links.includes(details.link)) links.push(details.link);
  const sourceLink = links[0] || null;

  // 1. Ask the model which places the message is about.
  let places = null;
  let outcome = "";
  try {
    const known = [
      details.name && `Place name: ${details.name}`,
      details.location && `Location: ${details.location}`,
      details.budget && `Budget: ${details.budget}`,
    ].filter(Boolean);
    const preview = await describeLinks(typedLinks);
    const inBank = (await listIdeas(tripId)).map((card) => card.name);
    const read = await extractPlaces({
      inBank,
      text: [text, ...known].filter(Boolean).join("\n"),
      imageDataUrl: imageUrl || preview.image, // a TikTok's cover often names the place
      destination: trip.destination,
      extraContext: preview.text,
    });
    places = read.places;
    outcome = read.outcome;
  } catch (error) {
    console.warn("Could not read the message with the model:", error.message);
  }

  // 2. If the model was unavailable, make one card from the raw text
  //    so the idea is never lost.
  //    A link with nothing else to go on makes no card. We ask for the name instead.
  const onlyALink = typedLinks.length > 0 && !withoutLinks(text) && !details.name && !imageUrl;
  const nothing = (ask) => ({ cards: [], duplicates: [], already: [], usedFallback: false, ask });
  if (places?.length === 0 && ["unclear", "elsewhere"].includes(outcome)) return nothing(outcome === "unclear" && typedLinks.length > 0 ? "link" : outcome);
  if (typedLinks.length > 0 && (places?.length === 0 || (places === null && onlyALink))) return nothing("link");
  // The same for a picture on its own that shows no place, or could not be read.
  if (imageUrl && !withoutLinks(text) && (places === null || places.length === 0)) return nothing("image");
  const usedFallback = places === null;
  if (usedFallback) {
    places = [fallbackPlace({ text, details, sourceLink, hasImage: Boolean(imageUrl), sender })];
  }

  const { cards, duplicates, already } = await savePlaces(
    trip,
    places.map((place) => ({ place, sender, sourceLink, details })),
    { checkPlaces: !usedFallback }
  );
  return { cards, duplicates, already, usedFallback, ask: null };
}

// The other name of the places saved a moment ago ("<trip> museedulouvre" -> card id).
const otherNames = new Map();

// Runs the work for one trip one piece after the other.
const queues = new Map();
function inTurn(tripId, work) {
  const mine = (queues.get(tripId) || Promise.resolve()).then(work, work);
  const end = mine.catch(() => {});
  queues.set(tripId, end);
  end.then(() => { if (queues.get(tripId) === end) queues.delete(tripId); });
  return mine;
}

// The second half of every idea's journey: drop what the bank already has,
// check each place against Google Places, save, and look for photos.
//   items  [{ place, sender, sourceLink, details }]
// Returns { cards, duplicates, already } (`already`: the ids of the cards the bank had).
async function savePlaces(trip, items, { checkPlaces = true, checkLater = false } = {}) {
  const tripId = trip.id;

  // 3. Drop places that are already in the bank.
  const bank = Object.fromEntries((await listIdeas(tripId)).map((card) => [normalizeName(card.name), card.id]));
  const taken = new Set(Object.keys(bank));
  const already = [];
  const fresh = [];
  const duplicates = [];
  for (const item of items) {
    const key = normalizeName(item.place.name);
    if (!key) continue;
    if (taken.has(key)) {
      duplicates.push(item.place.name);
      if (bank[key]) already.push(bank[key]);
    } else {
      taken.add(key);
      fresh.push(item);
    }
  }

  // 4. Check each place against Google Places, then save.
  //    A group chat brings many places at once, so there (`checkLater`) the
  //    cards are saved straight away with the model's own estimate and each
  //    one is checked once the answer has been sent.
  const rows = await Promise.all(
    fresh.map(async ({ place, sender, sourceLink, details }) => {
      const row = toCardRow(place, { tripId, sender, sourceLink, details });
      if (placesIsConfigured() && checkPlaces && !checkLater) Object.assign(row, await checkedDetails(row, trip.destination, details, place.local_name));
      return row;
    })
  );

  // Two messages can name the same place at the same moment, so the bank is
  // looked at once more right before saving, one save at a time for each trip.
  const cards = await inTurn(tripId, async () => {
    const now = Object.fromEntries((await listIdeas(tripId)).map((card) => [normalizeName(card.name), card.id]));
    // "Louvre Museum" and "Musée du Louvre" are one place, so its other name
    // counts too, on both cards.
    const ids = new Set(Object.values(now));
    const find = (name) => now[name] || (ids.has(otherNames.get(`${tripId} ${name}`)) && otherNames.get(`${tripId} ${name}`));
    const still = [];
    const others = [];
    rows.forEach((row, i) => {
      const other = normalizeName(fresh[i].place.local_name || "");
      const there = find(normalizeName(row.name)) || (other && find(other));
      if (there) { already.push(there); duplicates.push(row.name); }
      else { still.push(row); others.push(other); }
    });
    const saved = await insertCards(still);
    saved.forEach((card) => {
      const other = others[still.findIndex((row) => row.name === card.name)];
      if (other) otherNames.set(`${tripId} ${other}`, card.id);
    });
    return saved;
  });

  // 5. Find photos once the answer has been sent, so the cards appear right
  //    away and their photos follow a few seconds later.
  if (checkPlaces) {
    after(async () => {
      try {
      if (checkLater && placesIsConfigured()) {
        for (const card of cards) {
          const localName = fresh.find((item) => String(item.place.name).trim().slice(0, 120) === card.name)?.place.local_name;
          const changes = await checkedDetails(card, trip.destination, {}, localName);
          if (Object.keys(changes).length > 0) Object.assign(card, await updateCard(card.id, changes));
        }
      }
      await addPhotos(cards, trip.destination);
      } catch (error) {
        // For example the trip was deleted while its photos were being looked up.
        console.warn("Stopped filling in card details:", error.message);
      }
    });
  }

  return { cards, duplicates, already };
}

// Reads a stretch of exported group chat with one model call and saves the
// places it suggests, each under the person who actually sent it.
//
//   messages  [{ sender, text }] in the order they were sent
//
// Returns { cards, duplicates, unread }:
//   unread  links nobody explained, so no card could be made:
//           [{ sender, link, text }]
export async function createCardsFromChat(tripId, messages) {
  const trip = await getTrip(tripId);
  if (!trip) throw new Error("Trip not found");

  const lines = messages.map((message, i) => ({ n: i + 1, sender: message.sender, text: message.text.slice(0, 600) }));
  const linkOf = messages.map((message) => findLinks(message.text).map(fullLink)[0] || null);

  // What TikTok or Google Maps say about the links (Instagram says nothing).
  const notes = [];
  await Promise.all(
    linkOf.map(async (link, i) => {
      if (!link || notes.length >= 12) return;
      const preview = await describeLinks([link]);
      if (preview.text) notes.push(`Line ${i + 1}: ${preview.text}`);
    })
  );

  const places = await extractPlacesFromChat({
    lines, destination: trip.destination, extraContext: notes.join("\n"),
    inBank: (await listIdeas(tripId)).map((card) => card.name),
  });

  const explained = new Set(); // lines whose link ended up on a card
  const items = [];
  for (const place of places) {
    const at = Math.round(place.line) - 1;
    const message = messages[at];
    if (!message) continue;
    // The link may sit on the line itself, or on the same person's line next to it.
    let linkAt = linkOf[at] ? at : -1;
    if (linkAt === -1) {
      linkAt = [at + 1, at - 1].find((i) => linkOf[i] && messages[i].sender === message.sender && !withoutLinks(messages[i].text)) ?? -1;
    }
    if (linkAt !== -1) explained.add(linkAt);
    items.push({
      place,
      sender: message.sender,
      sourceLink: linkAt === -1 ? null : linkOf[linkAt],
      details: { sourceKind: "whatsapp" },
    });
  }

  const { cards, duplicates } = await savePlaces(trip, items, { checkLater: true });

  // Links that led to no place. Google Maps search links and the like are
  // left out; these are the posts people meant as ideas.
  const unread = [];
  linkOf.forEach((link, i) => {
    if (!link || explained.has(i)) return;
    if (!["TikTok", "Instagram"].includes(linkSource(link))) return;
    unread.push({ sender: messages[i].sender, link, text: withoutLinks(messages[i].text) });
  });

  return { cards, duplicates, unread };
}

// Finds a photo for each card that has none.
// A group chat can bring twenty cards at once, and Wikipedia turns away a
// burst of questions. So the cards are looked up one after another with a
// short gap, and the ones that got nothing are tried again after a pause,
// for as long as the time allows.
async function addPhotos(cards, destination) {
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const stopAt = Date.now() + 140_000;
  let missing = cards.filter((card) => !card.image_url);
  for (let round = 0; round < 4 && missing.length > 0 && Date.now() < stopAt; round++) {
    if (round > 0) await pause(10_000);
    const stillMissing = [];
    for (const card of missing) {
      const photo = Date.now() < stopAt ? await findPhoto(card, destination) : null;
      if (photo) await updateCard(card.id, { image_url: photo.url, image_page: photo.page });
      else stillMissing.push(card);
      if (missing.length > 1) await pause(800);
    }
    missing = stillMissing;
  }
  if (missing.length > 0) console.warn("No photo found for:", missing.map((card) => card.name).join(", "));
}

// A card can still come out of addPhotos with no photo: Wikipedia was busy,
// or the time ran out. So while somebody has the trip open (the "seen" route
// calls this about every half minute), one card that still has no photo gets
// another try. A new card is left alone for a few minutes (its first lookup
// may still be running), and the same card is tried at most three times,
// twenty minutes apart, so a place that simply has no photo is not asked
// about for ever.
const FIRST_LOOKUP_MS = 4 * 60 * 1000;
const TRY_AGAIN_MS = 20 * 60 * 1000;
const MAX_TRIES = 3;
const LOOK_AGAIN_MS = 2 * 60 * 1000;
const nothingMissingUntil = new Map(); // tripId -> no need to look at this trip before then
const tries = new Map();               // cardId -> { at, count }

export async function topUpPhotos(trip) {
  const now = Date.now();
  if (now < (nothingMissingUntil.get(trip.id) || 0)) return;
  const waiting = (await listIdeas(trip.id)).filter((card) => !card.image_url);
  const card = waiting.find((c) => {
    const tried = tries.get(c.id) || { at: 0, count: 0 };
    return now - new Date(c.created_at).getTime() > FIRST_LOOKUP_MS && tried.count < MAX_TRIES && now - tried.at > TRY_AGAIN_MS;
  });
  if (!card) {
    nothingMissingUntil.set(trip.id, now + LOOK_AGAIN_MS);
    return;
  }
  tries.set(card.id, { at: now, count: (tries.get(card.id)?.count || 0) + 1 });
  const photo = await findPhoto(card, trip.destination);
  if (photo) await updateCard(card.id, { image_url: photo.url, image_page: photo.page });
}

// Looks one place up (Google first, OpenStreetMap if Google cannot be asked)
// and returns what to change on its card: the real address, location, hours
// and photo. Returns {} when nothing was found. `localName` is the place's
// other name, if it has one: a map often only knows a place by that.
async function checkedDetails(card, destination, details, localName = "") {
  // The card's own rough position (the model's estimate) says where to look.
  const near = card.lat != null && card.lng != null ? { lat: Number(card.lat), lng: Number(card.lng) } : null;
  // A name in the local script is the one on the door, so Google gets that one.
  const localScript = /[^\u0000-\u024f\u1e00-\u1eff\u2000-\u206f]/.test(localName);
  try {
    let found = null;
    try {
      found = await findPlace(localScript ? localName : card.name, destination, near);
    } catch (error) {
      console.warn(`Google Places lookup failed for ${card.name}:`, error.message);
    }
    if (!found) found = await findPlaceFree([card.name, localName, card.address], destination, near);
    if (!found && card.lat == null && card.area) {
      // Nobody knows the exact spot. The neighbourhood still puts it on the
      // map, roughly, and the card keeps saying it has not been checked.
      const around = await findPlaceFree([card.area], destination);
      return around ? { lat: around.lat, lng: around.lng } : {};
    }
    if (!found) return {};
    const changes = { address: found.address || card.address, lat: found.lat, lng: found.lng, hours: found.hours || card.hours, verified: true };
    if (found.budget !== undefined && !details.budget) changes.budget = found.budget || card.budget;
    if (found.photo) {
      changes.image_url = found.photo.url;
      changes.image_page = found.photo.page;
    }
    return changes;
  } catch (error) {
    console.warn(`No lookup worked for ${card.name}:`, error.message);
    return {};
  }
}

// Somebody typed the address of a place that has no spot on the map, or the
// wrong one. Returns what to change on its card, or null when it is not found.
export async function locateByAddress(address, destination) {
  let found = null;
  if (placesIsConfigured()) found = await findPlace(address, destination).catch(() => null);
  if (!found) found = await findPlaceFree([address, address.split(",").slice(0, 2).join(",")], destination, null, true).catch(() => null);
  return found ? { address: fullAddress(address, found.address), lat: found.lat, lng: found.lng, verified: true } : null;
}

// What somebody typed, completed with the street address that was found:
// "The Shard" -> "The Shard, 32 London Bridge Street, London SE1 9SG".
// An address that was typed with its street and number stays as it was typed.
function fullAddress(typed, found) {
  const said = typed.slice(0, 200);
  if (!found || /\d/.test(typed) || found.toLowerCase().includes(typed.toLowerCase())) return found && !/\d/.test(typed) ? found : said;
  return `${said}, ${found}`.slice(0, 200);
}

// A stand-in "place" built from the message itself.
function fallbackPlace({ text, details, sourceLink, hasImage, sender }) {
  const words = withoutLinks(text);
  let name = details.name || words;
  if (!name && sourceLink) name = `${linkSource(sourceLink)} idea from ${sender}`;
  if (!name && hasImage) name = `Screenshot from ${sender}`;
  if (name.length > 60) name = name.slice(0, 57).trimEnd() + "...";
  return { name, note: details.name ? words : "", area: details.location || "", budget: details.budget };
}

// Cleans up whatever the model returned into a row for the cards table.
function toCardRow(place, { tripId, sender, sourceLink, details }) {
  const open = timeToMinutes(place.open);
  const close = timeToMinutes(place.close);
  let hours = null;
  if (open !== null && close !== null) {
    const day = [open, close > open ? close : close + 1440];
    hours = [day, day, day, day, day, day, day];
  }

  const budget = details.budget || place.budget;
  const lat = Number(place.lat);
  const lng = Number(place.lng);
  const hasPosition = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
  const duration = Math.round(Number(place.duration_min));

  return {
    trip_id: tripId,
    name: String(place.name).trim().slice(0, 120),
    note: place.note ? String(place.note).slice(0, 200) : null,
    address: place.address || null,
    area: place.area || details.location || null,
    lat: hasPosition ? lat : null,
    lng: hasPosition ? lng : null,
    category: CATEGORIES.includes(place.category) ? place.category : "other",
    budget: ["free", "$", "$$", "$$$"].includes(budget) ? budget : null,
    duration_min: duration >= 15 && duration <= 720 ? duration : 90,
    hours,
    suggested_by: sender,
    source_link: sourceLink,
    source_kind: details.sourceKind || "chat",
    verified: false,
  };
}
