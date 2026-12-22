// Looks a place up in Google Places to get its real address, coordinates and
// opening hours. Only used when GOOGLE_PLACES_KEY is set.

export function placesIsConfigured() {
  return Boolean(process.env.GOOGLE_PLACES_KEY);
}

const PRICE_TO_BUDGET = {
  PRICE_LEVEL_FREE: null,
  PRICE_LEVEL_INEXPENSIVE: "$",
  PRICE_LEVEL_MODERATE: "$$",
  PRICE_LEVEL_EXPENSIVE: "$$$",
  PRICE_LEVEL_VERY_EXPENSIVE: "$$$",
};

// Google lists opening "periods". We keep one [open, close] pair per weekday,
// in minutes after midnight, Sunday first. A day with no period is closed.
function periodsToHours(periods) {
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const hours = [null, null, null, null, null, null, null];
  for (const period of periods) {
    if (!period.open) continue;
    const day = period.open.day;
    const open = period.open.hour * 60 + (period.open.minute || 0);
    // No close time means the place never closes.
    let close = period.close ? period.close.hour * 60 + (period.close.minute || 0) : 1440;
    if (period.close && (period.close.day !== day || close <= open)) close += 1440; // closes after midnight
    if (!hours[day]) hours[day] = [open, close];
    else hours[day] = [Math.min(hours[day][0], open), Math.max(hours[day][1], close)];
  }
  return hours;
}

// Google writes some addresses partly in the local script ("Japan, 〒150-6145
// Tokyo, Shibuya, 2-chōme−24−１２ スクランブルスクエア"). The app is in English, so we
// keep only the parts written in Latin letters and put the country last.
function englishAddress(address) {
  if (!address) return "";
  const local = /[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/;
  if (!local.test(address)) return address;
  const parts = address.split(",").map((part) => part.replace(/〒\s*[\d-]+/, "").trim()).filter((part) => part && !local.test(part));
  return parts.reverse().join(", ");
}

let googleFullUntil = 0; // set when Google says the daily allowance is used up

// `near` ({ lat, lng }, optional) is roughly where the place should be: Google
// then prefers a match around there over one of the same name across town.
// Returns { name, address, lat, lng, hours, budget, photo } or null when nothing matched.
export async function findPlace(name, destination, near = null) {
  const locationBias = near ? { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 3000 } } : undefined;
  if (Date.now() < googleFullUntil) throw new Error("Google Places is over its daily allowance");
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_KEY,
      "X-Goog-FieldMask":
        "places.displayName,places.formattedAddress,places.location,places.regularOpeningHours.periods,places.priceLevel,places.photos,places.googleMapsUri",
    },
    body: JSON.stringify({ textQuery: `${name}, ${destination}`, pageSize: 1, languageCode: "en", locationBias }),
    signal: AbortSignal.timeout(8000),
  });
  // 429 means today's allowance is used up: stop asking for a while.
  if (response.status === 429) googleFullUntil = Date.now() + 10 * 60 * 1000;
  if (!response.ok) throw new Error(`Google Places answered ${response.status}`);

  const place = (await response.json()).places?.[0];
  if (!place?.location) return null;
  return {
    name: place.displayName?.text || name,
    address: englishAddress(place.formattedAddress),
    lat: place.location.latitude,
    lng: place.location.longitude,
    hours: periodsToHours(place.regularOpeningHours?.periods),
    budget: place.priceLevel in PRICE_TO_BUDGET ? PRICE_TO_BUDGET[place.priceLevel] : undefined,
    photo: await placePhoto(place),
  };
}

// Google's first photo of the place, as { url, page }, or null.
async function placePhoto(place) {
  const photo = place.photos?.[0];
  if (!photo) return null;
  try {
    // skipHttpRedirect makes Google answer with the photo's address, which
    // is safe to show in the browser because it does not contain our key.
    const response = await fetch(`https://places.googleapis.com/v1/${photo.name}/media?maxWidthPx=900&skipHttpRedirect=true`, {
      headers: { "X-Goog-Api-Key": process.env.GOOGLE_PLACES_KEY },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const { photoUri } = await response.json();
    return photoUri ? { url: photoUri, page: place.googleMapsUri || null } : null;
  } catch {
    return null;
  }
}

// ---------- the free stand-in: OpenStreetMap ----------

// When Google cannot be asked (the free daily allowance is used up), the place
// is looked up in OpenStreetMap instead. It gives a real address and
// coordinates, but no opening hours, price or photo.
//
// OpenStreetMap matches words, not meaning: asked for "Ponto Final, Lisbon"
// it once gave a restaurant of that name 45 km away, because that one is in
// the Lisbon district. So the search is kept to a box around where the place
// should be, and the nearest match wins:
//   - around `near`, the card's own rough position, when it has one
//   - otherwise around the trip's destination
// Nothing in the box means "not found": better no pin than a wrong one.
//
// OpenStreetMap asks for at most one question a second, so they wait in line.
const NEAR_KM = 10;          // how far from the card's own rough position a match may be
const DESTINATION_KM = 60;   // how far from the destination (day trips included)
let line = Promise.resolve();
const WIDE_KM = 150;          // a destination bigger than this is a country or a continent, not a city
const centers = new Map();   // destination -> { lat, lng, box, wide } or null, so each is asked once

// findPlaceFree(["Ponto Final"], "Lisbon, Portugal", { lat: 38.69, lng: -9.15 })
// The names are tried in order (its usual name, its local name, its address);
// empty ones are skipped. `near` is optional.
// `anywhere` is for an address somebody typed out in full: if it is not near the
// destination, it is looked for in the whole world.
// Returns { name, address, lat, lng, ... } or null.
export function findPlaceFree(names, destination, near = null, anywhere = false) {
  const tries = [...new Set(names.map((name) => String(name || "").trim()).filter(Boolean))];
  const turn = line.then(async () => {
    const hasNear = near && Number.isFinite(near.lat) && Number.isFinite(near.lng);
    // With a rough position, only a match close to it will do: the same name
    // somewhere else in the city is another place.
    const center = hasNear ? near : await whereIs(destination);
    if (!center && !anywhere) return null;
    for (const name of center ? tries : []) {
      // "Europe" or "Italy" is searched whole, the best known match first.
      const found = center.wide
        ? spotFrom(name, (await askOpenStreetMap({ q: name, limit: "1", viewbox: center.box, bounded: "1" }))[0])
        : await searchAround(name, center, hasNear ? NEAR_KM : DESTINATION_KM);
      if (found) return found;
    }
    return anywhere ? spotFrom(tries[0], (await askOpenStreetMap({ q: tries[0], limit: "1" }))[0]) : null;
  });
  line = turn.catch(() => null);
  return turn;
}

// One question to OpenStreetMap, after the polite one-second wait.
async function askOpenStreetMap(params) {
  await new Promise((done) => setTimeout(done, 1100));
  const query = new URLSearchParams({ format: "jsonv2", addressdetails: "1", "accept-language": "en", ...params });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`, {
    headers: { "User-Agent": "PlanIt/1.0 (https://plan-it-mu-ten.vercel.app; student trip-planning project)" },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`OpenStreetMap answered ${response.status}`);
  return response.json();
}

// Where the trip's destination is ("Lisbon, Portugal" -> its coordinates).
async function whereIs(destination) {
  if (!destination) return null;
  if (!centers.has(destination)) {
    const hit = (await askOpenStreetMap({ q: destination, limit: "1" }))[0];
    const [south, north, west, east] = (hit?.boundingbox || []).map(Number);
    const box = hit?.boundingbox ? [west, north, east, south].join(",") : null;
    const wide = Boolean(box) && (north - south) * 111 > WIDE_KM * 2 && !["city", "town", "municipality"].includes(hit.addresstype);
    centers.set(destination, hit ? { lat: Number(hit.lat), lng: Number(hit.lon), box, wide } : null);
  }
  return centers.get(destination);
}

// Roughly how far apart two points are, in km (fine for picking the nearest).
function kmBetween(a, b) {
  const dLat = (a.lat - b.lat) * 111;
  const dLng = (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

// Looks for `name` inside a box that reaches `km` from `point` and returns the
// match nearest to it.
async function searchAround(name, point, km) {
  const dLat = km / 111;
  const dLng = km / (111 * Math.cos((point.lat * Math.PI) / 180));
  const viewbox = [point.lng - dLng, point.lat + dLat, point.lng + dLng, point.lat - dLat].join(",");
  const hits = await askOpenStreetMap({ q: name, limit: "5", viewbox, bounded: "1" });
  const spots = hits.map((hit) => ({ hit, lat: Number(hit.lat), lng: Number(hit.lon) })).filter((spot) => Number.isFinite(spot.lat) && Number.isFinite(spot.lng));
  if (spots.length === 0) return null;
  spots.sort((a, b) => kmBetween(a, point) - kmBetween(b, point));
  return spotFrom(name, spots[0].hit);
}

// Countries that write the house number after the street ("Via Roma 12").
const NUMBER_LAST = new Set("at be bg ch cz de dk ee es fi gr hr hu is it lt lv nl no pl pt ro rs se si sk tr br ar cl co mx pe uy".split(" "));

// The street address the way it is written on a letter: "12 Dean Street,
// London W1D 3RS, United Kingdom". Without a street, the neighbourhood stands in.
function streetAddress(a = {}) {
  const parts = NUMBER_LAST.has(a.country_code) ? [a.road || a.pedestrian, a.house_number] : [a.house_number, a.road || a.pedestrian];
  const street = a.road || a.pedestrian ? parts.filter(Boolean).join(" ") : "";
  const city = /^(City of Westminster|City of London|(London|Royal) Borough)/.test(a.city || "") ? "London" : a.city || a.town || a.village || a.municipality || a.state;
  return [street || a.suburb || a.neighbourhood || a.quarter, [city, a.postcode].filter(Boolean).join(" "), a.country].filter(Boolean).join(", ");
}

// One OpenStreetMap answer in the shape the app uses, or null.
function spotFrom(name, hit) {
  const [lat, lng] = [Number(hit?.lat ?? NaN), Number(hit?.lon ?? NaN)];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { name, address: streetAddress(hit.address), lat, lng, hours: null, budget: undefined, photo: null };
}

// Finds an airport or a station anywhere in the world, by its code or name:
// "LGA", "Haneda Airport", "Gare du Nord". Returns { code, name, city, lat, lng } or null.
export function findAirport(words) {
  const text = String(words).trim();
  const code = /^[A-Za-z]{3}$/.test(text) ? text.toUpperCase() : "";
  const turn = line.then(async () => {
    const hits = await askOpenStreetMap({ q: code ? `${code} airport` : text, limit: "5" });
    const hit = hits.find((h) => h.category === "aeroway" || h.type === "aerodrome") || (code ? null : hits[0]);
    if (!hit) return null;
    const a = hit.address || {};
    return { code, name: hit.name || text, city: a.city || a.town || a.village || "", lat: Number(hit.lat), lng: Number(hit.lon) };
  });
  line = turn.catch(() => null);
  return turn;
}
