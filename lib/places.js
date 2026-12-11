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

// Returns { name, address, lat, lng, hours, budget, photo } or null when nothing matched.
export async function findPlace(name, destination) {
  if (Date.now() < googleFullUntil) throw new Error("Google Places is over its daily allowance");
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_KEY,
      "X-Goog-FieldMask":
        "places.displayName,places.formattedAddress,places.location,places.regularOpeningHours.periods,places.priceLevel,places.photos,places.googleMapsUri",
    },
    body: JSON.stringify({ textQuery: `${name}, ${destination}`, pageSize: 1, languageCode: "en" }),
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
// OpenStreetMap asks for at most one question a second, so they wait in line.
let line = Promise.resolve();

export function findPlaceFree(name, destination) {
  const turn = line.then(async () => {
    await new Promise((done) => setTimeout(done, 1100));
    return askOpenStreetMap(name, destination);
  });
  line = turn.catch(() => null);
  return turn;
}

async function askOpenStreetMap(name, destination) {
  const query = new URLSearchParams({ q: `${name}, ${destination}`, format: "jsonv2", limit: "1", addressdetails: "1", "accept-language": "en" });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`, {
    headers: { "User-Agent": "PlanIt/1.0 (https://plan-it-mu-ten.vercel.app; student trip-planning project)" },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`OpenStreetMap answered ${response.status}`);
  const hit = (await response.json())[0];
  if (!hit) return null;
  const a = hit.address || {};
  const street = [a.road, a.house_number].filter(Boolean).join(" ");
  const address = [street, a.suburb || a.neighbourhood || a.city_district, a.city || a.town || a.village].filter(Boolean).join(", ");
  return { name, address, lat: Number(hit.lat), lng: Number(hit.lon), hours: null, budget: undefined, photo: null };
}
