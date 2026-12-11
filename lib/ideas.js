// The single door every idea comes through.
// The chat panel, bulk paste and the public API all call createCardsFromMessage.

import { after } from "next/server";
import { CATEGORIES, normalizeName, timeToMinutes } from "./cards";
import { getTrip, insertCards, listCards, updateCard } from "./db";
import { describeLinks, findLinks, linkSource, withoutLinks } from "./links";
import { extractPlaces } from "./llm";
import { findPhoto } from "./photos";
import { findPlace, placesIsConfigured } from "./places";

// Turns one message into Activity Cards and saves them.
//
//   tripId    the trip the message belongs to
//   sender    the member who sent it
//   text      what they wrote or pasted (may contain links)
//   imageUrl  optional screenshot, as a data URL
//   details   optional facts the sender already knows:
//             { name, location, budget, link, sourceKind }
//
// Returns { cards, duplicates, usedFallback, ask }:
//   cards         the new cards, as saved
//   duplicates    names that were already in the bank, so no card was made
//   usedFallback  true when the model could not be used and the card was
//                 made from the raw text instead
export async function createCardsFromMessage(tripId, sender, text, imageUrl, details = {}) {
  const trip = await getTrip(tripId);
  if (!trip) throw new Error("Trip not found");

  const typedLinks = findLinks(text);
  const links = [...typedLinks];
  if (details.link && !links.includes(details.link)) links.push(details.link);
  const sourceLink = links[0] || null;

  // 1. Ask the model which places the message is about.
  let places = null;
  try {
    const known = [
      details.name && `Place name: ${details.name}`,
      details.location && `Location: ${details.location}`,
      details.budget && `Budget: ${details.budget}`,
    ].filter(Boolean);
    const preview = await describeLinks(links);
    places = await extractPlaces({
      text: [text, ...known].filter(Boolean).join("\n"),
      imageDataUrl: imageUrl || preview.image, // a TikTok's cover often names the place
      destination: trip.destination,
      extraContext: preview.text,
    });
  } catch (error) {
    console.warn("Could not read the message with the model:", error.message);
  }

  // 2. If the model was unavailable, make one card from the raw text
  //    so the idea is never lost.
  //    A link with nothing else to go on makes no card. We ask for the name instead.
  const onlyALink = typedLinks.length > 0 && !withoutLinks(text) && !details.name && !imageUrl;
  if (typedLinks.length > 0 && (places?.length === 0 || (places === null && onlyALink))) {
    return { cards: [], duplicates: [], usedFallback: false, ask: true };
  }
  const usedFallback = places === null;
  if (usedFallback) {
    places = [fallbackPlace({ text, details, sourceLink, hasImage: Boolean(imageUrl), sender })];
  }

  // 3. Drop places that are already in the bank.
  const taken = new Set((await listCards(tripId)).map((card) => normalizeName(card.name)));
  const fresh = [];
  const duplicates = [];
  for (const place of places) {
    const key = normalizeName(place.name);
    if (!key) continue;
    if (taken.has(key)) {
      duplicates.push(place.name);
    } else {
      taken.add(key);
      fresh.push(place);
    }
  }

  // 4. Check each place against Google Places, find a photo, then save.
  const rows = await Promise.all(
    fresh.map(async (place) => {
      const row = toCardRow(place, { tripId, sender, sourceLink, details });
      if (placesIsConfigured() && !usedFallback) {
        try {
          const found = await findPlace(place.name, trip.destination);
          if (found) {
            row.address = found.address || row.address;
            row.lat = found.lat;
            row.lng = found.lng;
            row.hours = found.hours || row.hours;
            if (found.budget !== undefined && !details.budget) row.budget = found.budget || row.budget;
            row.verified = true;
            if (found.photo) {
              row.image_url = found.photo.url;
              row.image_page = found.photo.page;
            }
          }
        } catch (error) {
          console.warn(`Google Places lookup failed for ${place.name}:`, error.message);
        }
      }
      return row;
    })
  );

  const cards = await insertCards(rows);

  // 5. Find photos once the answer has been sent, so the cards appear right
  //    away and their photos follow a few seconds later.
  if (!usedFallback) after(() => addPhotos(cards, trip.destination));

  return { cards, duplicates, usedFallback, ask: false };
}

// Finds a photo for each card that has none, one card at a time.
async function addPhotos(cards, destination) {
  for (const card of cards) {
    if (card.image_url) continue;
    const photo = await findPhoto(card, destination);
    if (photo) await updateCard(card.id, { image_url: photo.url, image_page: photo.page });
  }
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
