// Flights: finding one by its number, and the two places it joins. Server only.
//
// The route of a flight number comes from adsbdb.com, a free public list. It
// knows which airports a number flies between, but not the times (those cost
// money everywhere), so the organizer types the times from the ticket.

import { findAirport } from "./places.js";
import { distanceKm } from "./travel.js";

// Tickets print the short airline code (BA117). The list knows some flights
// only by the long one that pilots use (BAW117), so both are tried.
const LONG_CODES = {
  AA: "AAL", AC: "ACA", AF: "AFR", AI: "AIC", AS: "ASA", AT: "RAM", AV: "AVA", AY: "FIN", AZ: "ITY", BA: "BAW", BR: "EVA", B6: "JBU",
  CA: "CCA", CI: "CAL", CM: "CMP", CX: "CPA", CZ: "CSN", DL: "DAL", EI: "EIN", EK: "UAE", ET: "ETH", EW: "EWG", EY: "ETD", FI: "ICE",
  FR: "RYR", F9: "FFT", GA: "GIA", HA: "HAL", HU: "CHH", IB: "IBE", JL: "JAL", KE: "KAL", KL: "KLM", KQ: "KQA", LA: "LAN", LH: "DLH",
  LO: "LOT", LX: "SWR", MH: "MAS", MS: "MSR", MU: "CES", NH: "ANA", NK: "NKS", NZ: "ANZ", OS: "AUA", OZ: "AAR", PR: "PAL", QF: "QFA",
  QR: "QTR", SA: "SAA", SK: "SAS", SN: "BEL", SQ: "SIA", SV: "SVA", TG: "THA", TK: "THY", TP: "TAP", UA: "UAL", UX: "AEA", U2: "EZY",
  VN: "HVN", VS: "VIR", VY: "VLG", WN: "SWA", WS: "WJA", W6: "WZZ",
};

const end = (airport) => ({
  code: airport.iata_code, name: airport.name, city: airport.municipality,
  lat: airport.latitude, lng: airport.longitude,
});

// "ba 0117" -> { number: "BA117", airline, from, to }, or null when nobody knows it.
export async function findFlight(typed) {
  const match = /^([A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})0*(\d{1,4}[A-Z]?)$/.exec(String(typed || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
  if (!match) return null;
  const [, airline, digits] = match;
  const tries = [LONG_CODES[airline] && LONG_CODES[airline] + digits, airline + digits].filter(Boolean);
  for (const callsign of tries) {
    const response = await fetch(`https://api.adsbdb.com/v0/callsign/${callsign}`, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) continue; // it answers 404 for a number it does not know
    const route = (await response.json()).response?.flightroute;
    if (route?.origin && route?.destination) {
      return { number: airline + digits, airline: route.airline?.name || "", from: end(route.origin), to: end(route.destination) };
    }
  }
  return null;
}

// One end of the journey as the form sent it: already found, or only its words.
async function readEnd(sent) {
  const name = String(sent?.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!name) return null;
  const [lat, lng] = [sent.lat, sent.lng].map((n) => (n === null || n === undefined ? NaN : Number(n)));
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { code: String(sent.code || "").slice(0, 4), name, city: String(sent.city || "").slice(0, 80), lat, lng };
  }
  const found = await findAirport(name).catch(() => null);
  return found || { code: "", name, city: "", lat: null, lng: null };
}

// What to save on the card for the flight in the form: { flight, address, lat, lng },
// or null when neither end was filled in. The card's own position is the end
// nearer to the rest of the trip, so the map does not zoom out over an ocean.
export async function flightDetails(sent, cards, dayIndex) {
  const from = await readEnd(sent?.from);
  const to = await readEnd(sent?.to);
  if (!from && !to) return null;
  const flight = { number: String(sent.number || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8), airline: String(sent.airline || "").slice(0, 60), from, to };
  const ends = [to, from].filter((place) => place && place.lat != null);
  const others = cards.filter((card) => card.kind !== "flight" && card.lat != null && card.lng != null);
  let near = ends[0] || null;
  if (ends.length === 2 && others.length > 0) {
    const closest = (place) => Math.min(...others.map((card) => distanceKm(place, card)));
    near = closest(to) <= closest(from) ? to : from;
  } else if (ends.length === 2 && dayIndex > 0) near = from;
  const label = (place) => (place ? (place.code ? `${place.name} (${place.code})` : place.name) : "");
  return { flight, address: [label(from), label(to)].filter(Boolean).join(" to "), lat: near?.lat ?? null, lng: near?.lng ?? null };
}
