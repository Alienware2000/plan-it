// How a trip's dates are written out. Safe to import anywhere.

// "2027-05-14", "2027-05-18" -> "May 14 to 18, 2027"
// A trip of one day is written as that day alone: "Aug 1, 2027".
export function formatDates(start, end) {
  const a = new Date(`${start}T12:00:00`);
  const b = new Date(`${end}T12:00:00`);
  const month = (d) => d.toLocaleDateString("en-US", { month: "short" });
  if (start === end) return `${month(a)} ${a.getDate()}, ${a.getFullYear()}`;
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const first = `${month(a)} ${a.getDate()}`;
  const last = sameMonth ? `${b.getDate()}` : `${month(b)} ${b.getDate()}`;
  return `${first} to ${last}, ${b.getFullYear()}`;
}

// How long ago something happened, in a few words: "just now", "5 min ago",
// "3 h ago", "2 days ago", then the date ("Dec 3").
export function timeAgo(when, now = Date.now()) {
  if (!when) return "";
  const minutes = Math.floor((now - new Date(when).getTime()) / 60000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (60 * 24));
  if (days < 7) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(when).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ---------- choosing the dates of a new trip ----------

const MOST_DAYS = 60; // longer than this is nearly always a mistyped year

// How many days a trip has, counting the first and the last ("2027-05-10", "2027-05-14" -> 5).
export function tripLength(startDate, endDate) {
  return Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000) + 1;
}

// What is wrong with these dates, in words, or "" when they are fine.
export function datesProblem(startDate, endDate) {
  if (!startDate || !endDate) return "Pick the day the trip starts and the day it ends.";
  const days = tripLength(startDate, endDate);
  if (days < 1) return "The trip ends before it starts. Check the dates.";
  if (days > MOST_DAYS) return `That is ${days} days. A trip can be up to ${MOST_DAYS} days long.`;
  return "";
}
