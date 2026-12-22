// How long it takes to get from one stop to the next, and how.
//
// Nothing here asks a maps service (those cost money). Every time is an
// estimate worked out from the straight-line distance between two places,
// with numbers that allow for streets not being straight and for waiting.
// The planner (lib/itinerary.js) and the travel chips on the plan both use
// this file, so they always agree.
//
// This file has no imports, so it can be read and tested by itself.

// ---------- settings you can tune ----------

export const TRAVEL = {
  walkUnderKm: 1.2,          // with no mode chosen, shorter hops are walked and longer ones go by transit
  walkMinutesPerKm: 15,      // walking pace, allowing for streets not being straight
  transitBaseMinutes: 10,    // getting to the platform, waiting, getting out
  transitMinutesPerKm: 3,    // city train or bus
  driveBaseMinutes: 8,       // finding the car or taxi, then parking or being dropped off
  driveMinutesPerKm: 2.5,    // city driving
  bikeBaseMinutes: 3,        // unlocking and locking up
  bikeMinutesPerKm: 5,       // an easy city pace
};

// The four ways to travel a leg, in the order they are offered.
export const MODES = ["walk", "transit", "drive", "bike"];

export const MODE_LABELS = { walk: "Walk", transit: "Transit", drive: "Drive", bike: "Bike" };

// How a leg reads after its minutes: "15 min walk", "25 min by transit".
export const MODE_PHRASES = { walk: "walk", transit: "by transit", drive: "drive", bike: "by bike" };

const located = (place) => place && place.lat != null && place.lng != null;

// A flight or train starts in one place and ends in another. These give the
// place you leave a stop from, and the place you arrive at to start it. For
// any other stop both are the stop itself.
export const leaveFrom = (card) => (card?.flight?.to?.lat != null ? card.flight.to : card);
export const arriveAt = (card) => (card?.flight?.from?.lat != null ? card.flight.from : card);

// Further apart than this is a journey of its own (a flight or a long train),
// not a hop across town, so no walking or transit time is made up for it.
const TOO_FAR_KM = 400;

// ---------- distance ----------

// Straight-line distance between two places ({ lat, lng }), in kilometres.
export function distanceKm(a, b) {
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// ---------- minutes ----------

// The mode the app picks when the organizer has not chosen one.
export function defaultMode(km) {
  return km < TRAVEL.walkUnderKm ? "walk" : "transit";
}

// Estimated minutes for a distance by one mode, rounded up to 5 (at least 5).
export function estimateMinutes(km, mode) {
  let minutes = km * TRAVEL.walkMinutesPerKm;
  if (mode === "transit") minutes = TRAVEL.transitBaseMinutes + km * TRAVEL.transitMinutesPerKm;
  if (mode === "drive") minutes = TRAVEL.driveBaseMinutes + km * TRAVEL.driveMinutesPerKm;
  if (mode === "bike") minutes = TRAVEL.bikeBaseMinutes + km * TRAVEL.bikeMinutesPerKm;
  return Math.max(5, Math.ceil(minutes / 5) * 5);
}

// ---------- legs: the mode the organizer chose for a pair of stops ----------

// The name a leg is saved under in trip.legs: "<from card id>><to card id>".
// It names the two stops, not a place in the day, so the choice survives a
// rebuild whenever the same two stops end up next to each other again.
export function legKey(fromCard, toCard) {
  return `${fromCard.id}>${toCard.id}`;
}

// The mode chosen for this pair, or null when the organizer has not chosen.
export function chosenMode(legs, fromCard, toCard) {
  const mode = legs ? legs[legKey(fromCard, toCard)] : null;
  return MODES.includes(mode) ? mode : null;
}

// Everything about one leg: { mode, minutes, km, chosen }.
//   mode     the chosen mode, or the app's guess from the distance
//   minutes  the estimate for that mode (0 when either stop has no location)
//   chosen   true when the organizer picked the mode
// `legs` is trip.legs; leave it out to get the app's own guess.
export function legBetween(fromCard, toCard, legs = null) {
  const [start, end] = [leaveFrom(fromCard), arriveAt(toCard)];
  if (!located(start) || !located(end)) return { mode: null, minutes: 0, km: null, chosen: false };
  const km = distanceKm(start, end);
  if (km > TOO_FAR_KM) return { mode: null, minutes: 0, km, chosen: false };
  const picked = chosenMode(legs, fromCard, toCard);
  const mode = picked || defaultMode(km);
  return { mode, minutes: estimateMinutes(km, mode), km, chosen: Boolean(picked) };
}

// Estimated minutes from one stop to the next. With `legs`, a chosen mode is used.
export function travelMinutes(fromCard, toCard, legs = null) {
  return legBetween(fromCard, toCard, legs).minutes;
}

// The choices to offer for a leg, one per mode:
//   [{ mode, label, minutes, selected }]
// `selected` marks the mode in use now (chosen, or the app's guess).
// Returns [] when either stop has no location, since nothing can be estimated.
export function travelOptions(fromCard, toCard, legs = null) {
  const [start, end] = [leaveFrom(fromCard), arriveAt(toCard)];
  if (!located(start) || !located(end)) return [];
  const km = distanceKm(start, end);
  if (km > TOO_FAR_KM) return [];
  const current = chosenMode(legs, fromCard, toCard) || defaultMode(km);
  return MODES.map((mode) => ({ mode, label: MODE_LABELS[mode], minutes: estimateMinutes(km, mode), selected: mode === current }));
}

// A leg in words: "15 min walk", "1 h 5 min by transit".
// `minutes` is the travel time saved on the stop (card.travel_min).
export function legText(minutes, mode) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  let span = `${minutes} min`;
  if (minutes >= 60) span = rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  return mode ? `${span} ${MODE_PHRASES[mode]}` : `${span} travel`;
}
