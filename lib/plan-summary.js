// The plan in words: one tidy, day-by-day summary of a trip.
//
// The PDF, the video and the "Plan update" post in the group chat are all
// built from the summary this file makes, so the three never disagree.
// Safe to import anywhere, in the browser or on the server.

import { cardEnd, formatTime, KIND_LABELS } from "./cards";
import { dayColor, daysFromCards } from "./itinerary";
import { legBetween, legText } from "./travel";

const located = (card) => card.lat != null && card.lng != null;

// "Friday, May 14"
function dayTitle(date) {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

// "May 14 to 18, 2027", or "May 30 to June 2, 2027" across two months.
function dateRange(trip) {
  const start = new Date(`${trip.start_date}T12:00:00Z`);
  const end = new Date(`${trip.end_date}T12:00:00Z`);
  const month = (date) => date.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  const year = end.getUTCFullYear();
  if (trip.start_date === trip.end_date) return `${month(start)} ${start.getUTCDate()}, ${year}`;
  if (month(start) === month(end) && start.getUTCFullYear() === year) {
    return `${month(start)} ${start.getUTCDate()} to ${end.getUTCDate()}, ${year}`;
  }
  return `${month(start)} ${start.getUTCDate()} to ${month(end)} ${end.getUTCDate()}, ${year}`;
}

// Builds the summary.
//   trip   the trip (name, destination, dates, members, legs)
//   cards  every card on the trip (only the scheduled ones are used)
//   days   optional: the plan as daysFromCards gives it, when the caller
//          already has it
//
// Returns:
//   { name, destination, dates, members, stopCount, dayCount, headline,
//     days: [{ index, title, color, staying, count, items }] }
//
// Each day's `items` are in time order:
//   { number, id, type, kind, label, name, time, until, address, notes, link,
//     reserved, travel, travelChosen, travelFrom, travelFromId, lat, lng,
//     onMap, dayIndex, color }
//   type    "stop", or "checkin" / "checkout" for a stay over one or more nights
//   number  1, 2, 3 down the day. A check-out has no number (0): the stay was
//           already counted on the day the group checked in, so every card on
//           the plan is numbered exactly once and the days add up to the
//           trip's "N stops". `count` is how many numbered items the day has.
//   label   "" for a voted idea, else "Event", "Stay", "Flight or travel",
//           "Check in" or "Check out"
//   travel  how the group gets here from the stop before it ("15 min walk"),
//           or "" for the first stop of the day. `travelFrom` is the name of
//           that stop (and `travelFromId` its id): a check-in line can sort
//           in between the two, and then the travel has to say where from.
//   onMap   true when it gets a dot on the map (it has a location, and it is
//           not a check-out, which would sit on top of its own check-in)
// `staying` is the name of the place the group sleeps that night, or "".
export function planSummary(trip, cards, days = null) {
  const plan = days || daysFromCards(trip, cards);

  const summaryDays = plan.map((day) => {
    const color = dayColor(day.index);
    const items = [];

    // What happens that day. Travel is the time saved on the stop; the mode
    // is the one the organizer chose for this pair, or the app's own guess.
    day.stops.forEach((card, i) => {
      const before = i > 0 ? day.stops[i - 1] : null;
      const leg = before ? legBetween(before, card, trip.legs) : null;
      const minutes = card.travel_min || 0;
      const kind = card.kind || "idea";
      items.push({
        sort: card.start_min,
        id: card.id, type: "stop", kind,
        label: kind === "idea" ? "" : KIND_LABELS[kind] || "",
        name: card.name,
        time: formatTime(card.start_min),
        until: formatTime(card.start_min + card.duration_min),
        address: card.address || card.area || "",
        notes: card.notes || "",
        link: card.attachment_link || "",
        reserved: Boolean(card.reserved),
        travel: before && minutes > 0 ? legText(minutes, leg.mode) : "",
        travelChosen: Boolean(before && minutes > 0 && leg.chosen),
        travelFrom: before && minutes > 0 ? before.name : "",
        travelFromId: before && minutes > 0 ? before.id : null,
        lat: card.lat, lng: card.lng, onMap: located(card),
      });
    });

    // A stay over one or more nights: a "Check in" line on its first day
    // and a "Check out" line on its last.
    for (const stay of day.stays || []) {
      const end = cardEnd(stay);
      const base = {
        id: stay.id, kind: "stay", name: stay.name,
        address: stay.address || stay.area || "", notes: "", link: stay.attachment_link || "",
        reserved: false, travel: "", travelChosen: false, travelFrom: "", travelFromId: null, lat: stay.lat, lng: stay.lng,
      };
      if (stay.day_index === day.index) {
        items.push({ ...base, sort: stay.start_min, type: "checkin", label: "Check in", time: formatTime(stay.start_min), until: "", notes: stay.notes || "", onMap: located(stay) });
      }
      if (end.dayIndex === day.index) {
        items.push({ ...base, sort: end.minute, type: "checkout", label: "Check out", time: formatTime(end.minute), until: "", onMap: false });
      }
    }

    items.sort((a, b) => a.sort - b.sort);
    // Number them down the day. A check-out is not a new stop, so it gets none.
    let count = 0;
    for (const item of items) {
      item.number = item.type === "checkout" ? 0 : ++count;
      item.dayIndex = day.index;
      item.color = color;
      delete item.sort;
    }

    // Where the group sleeps tonight: a stay that covers this day and does
    // not end on it.
    const tonight = (day.stays || []).find((stay) => cardEnd(stay).dayIndex > day.index);
    return { index: day.index, title: dayTitle(day.date), color, staying: tonight ? tonight.name : "", count, items };
  });

  // Counted the way the Plan tab counts: every card that is on the plan.
  const stopCount = cards.filter((card) => card.status === "scheduled").length;
  const dayCount = summaryDays.length;
  return {
    name: trip.name,
    destination: trip.destination || "",
    dates: dateRange(trip),
    members: trip.members || [],
    stopCount, dayCount,
    headline: `${stopCount} ${stopCount === 1 ? "stop" : "stops"} over ${dayCount} ${dayCount === 1 ? "day" : "days"}`,
    days: summaryDays,
  };
}

// One line of the group chat post: "9 AM  Ueno Park".
function chatLine(item) {
  let line = `${item.time}  ${item.type === "stop" ? "" : `${item.label}: `}${item.name}`;
  // A flight is always fixed, so only real reservations are marked.
  if (item.reserved && item.kind !== "flight") line += " (reserved)";
  // Only the travel the organizer chose is spelled out, to keep the post short.
  if (item.travelChosen) line += ` (${item.travel} there)`;
  return line;
}

// The "Plan update" message for the group chat, as plain text:
//   Plan update: <trip name>
//
//   Friday, May 14
//   9 AM  Ueno Park
//   ...
//
//   See the full plan: <share link>
// `shareUrl` is the read-only link (leave it out and the last line is left out).
export function planUpdateText(summary, shareUrl = "") {
  const blocks = [`Plan update: ${summary.name}`];
  for (const day of summary.days) {
    const lines = day.items.length > 0 ? day.items.map(chatLine) : ["Free day"];
    blocks.push([day.title, ...lines].join("\n"));
  }
  if (shareUrl) blocks.push(`See the full plan: ${shareUrl}`);
  return blocks.join("\n\n");
}

// A file name made from the trip's name: "Tokyo with the girls!" -> "tokyo-with-the-girls".
export function fileStem(name) {
  const stem = (name || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return stem || "trip";
}
