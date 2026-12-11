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

// Returns { name, address, lat, lng, hours, budget, photo } or null when nothing matched.
export async function findPlace(name, destination) {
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
