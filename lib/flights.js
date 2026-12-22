// Flights: finding one by its number, and the two places it joins. Server only.
//
// Which airports a flight number joins comes from two free public lists:
//   1. the Virtual Radar Server list (public domain, updated almost daily)
//   2. adsbdb.com, which knows more numbers but is older
// They do not always agree: airlines reuse numbers, and one number can fly there
// and back. So every likely answer is given, and the person picks theirs. The
// lists do not know the times (those cost money everywhere), so those are typed.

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

// Smaller airlines fly for the big ones under their numbers, mostly from 3000 up:
// Republic flies some American Airlines flights, for example.
const PARTNERS = {
  AA: ["RPA", "JIA", "ENY", "PDT", "SKW"], DL: ["EDV", "RPA", "SKW"], UA: ["RPA", "SKW", "GJS", "ASH", "UCA"],
  AS: ["QXE", "SKW"], AC: ["JZA"],
};
const MOST_CHOICES = 5;

const ask = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (response.status === 404) return null; // the list does not know this number
  if (!response.ok) throw new Error(`The flight list answered ${response.status}`);
  return response.json();
};

// The first list: the airports a flight calls at, in order.
async function fromRadarList(callsign) {
  const found = await ask(`https://vrs-standing-data.adsb.lol/routes/${callsign.slice(0, 2)}/${callsign}.json`);
  return (found?._airports || []).filter((airport) => airport.iata)
    .map((airport) => ({ code: airport.iata, name: airport.name, city: airport.location, lat: airport.lat, lng: airport.lon }));
}

// The second list: one start and one end, and the airline's name.
async function fromAdsbdb(callsign) {
  const route = (await ask(`https://api.adsbdb.com/v0/callsign/${callsign}`))?.response?.flightroute;
  if (!route?.origin || !route?.destination) return { airline: route?.airline?.name || "", stops: [] };
  const end = (airport) => ({ code: airport.iata_code, name: airport.name, city: airport.municipality, lat: airport.latitude, lng: airport.longitude });
  return { airline: route.airline?.name || "", stops: [end(route.origin), end(route.destination)] };
}

// "ba 0117" -> the flights it may be, the likeliest first: [{ number, airline, from, to }].
// Empty when nobody knows the number.
export async function findFlights(typed) {
  const match = /^([A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})0*(\d{1,4}[A-Z]?)$/.exec(String(typed || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
  if (!match) return [];
  const [, code, digits] = match;
  const callsigns = [(LONG_CODES[code] || code) + digits];
  if (parseInt(digits, 10) >= 3000) callsigns.push(...(PARTNERS[code] || []).map((partner) => partner + digits));

  let failed = 0;
  const quiet = (work, empty) => work.catch(() => { failed += 1; return empty; });
  const [older, ...routes] = await Promise.all([
    quiet(fromAdsbdb(callsigns[0]), { airline: "", stops: [] }),
    ...callsigns.map((callsign) => quiet(fromRadarList(callsign), [])),
  ]);
  if (failed === callsigns.length + 1) throw new Error("No flight list answered");

  const flights = [];
  const add = (from, to) => {
    if (from.code === to.code || flights.some((flight) => flight.from.code === from.code && flight.to.code === to.code)) return;
    flights.push({ number: code + digits, airline: older.airline, from, to });
  };
  for (const stops of routes) {
    stops.slice(1).forEach((stop, i) => add(stops[i], stop));      // each hop
    if (stops.length > 2) add(stops[0], stops[stops.length - 1]);  // staying on board to the end
  }
  if (older.stops.length === 2) add(...older.stops);
  return flights.slice(0, MOST_CHOICES);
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
