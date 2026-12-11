// Small shared facts about Activity Cards. Safe to import anywhere,
// in the browser or on the server.

export const CATEGORIES = ["food", "sight", "activity", "shopping", "nightlife", "nature", "other"];

export const CATEGORY_LABELS = {
  food: "Food",
  sight: "Sight",
  activity: "Activity",
  shopping: "Shopping",
  nightlife: "Nightlife",
  nature: "Nature",
  other: "Other",
};

export const BUDGETS = ["$", "$$", "$$$"];

// "13:30" -> 810 (minutes after midnight). Returns null if it is not a time.
export function timeToMinutes(time) {
  const match = /^(\d{1,2}):(\d{2})$/.exec((time || "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

// 810 -> "1:30 PM"
export function formatTime(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(m / 60);
  const minute = m % 60;
  const suffix = hour < 12 ? "AM" : "PM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${hour12} ${suffix}` : `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

// 90 -> "1.5 h", 45 -> "45 min"
export function formatDuration(minutes) {
  if (!minutes) return "";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} h`;
}

// Opening hours for a weekday (0 = Sunday), as "10 AM to 6 PM".
// `hours` is the card's 7-entry list; returns "" when unknown.
export function formatHours(hours, weekday) {
  if (!Array.isArray(hours)) return "";
  const today = hours[weekday];
  if (!today) return "Closed";
  if (today[0] === 0 && today[1] >= 1440) return "Open 24 hours";
  return `${formatTime(today[0])} to ${formatTime(today[1])}`;
}

// Most cards have the same hours most days. This picks the commonest to show
// when no particular day is in view.
export function usualHours(hours) {
  if (!Array.isArray(hours)) return "";
  const counts = {};
  for (let day = 0; day < 7; day++) {
    const label = formatHours(hours, day);
    counts[label] = (counts[label] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

// Used to spot the same place suggested twice: "teamLab Planets!" -> "teamlabplanets"
export function normalizeName(name) {
  return (name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// A length of time in words: 35 -> "35 min", 320 -> "5 h 20 min", 120 -> "2 h"
export function formatSpan(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// The one person who runs a trip. Trips made before this was recorded have
// no organizer saved; there it is the first member (the person who made it).
export function organizerOf(trip) {
  return trip.organizer || trip.members[0] || null;
}
