// Suggested changes to the plan, in words. Safe to import anywhere.
//
// A member cannot change the plan; they suggest a change and the organizer
// approves or declines it. The open suggestions are saved on the trip:
//   trip.suggestions = [{ id, member, cardId, dayIndex, text, at }]
// dayIndex is the day it would move to (0 = first day), or null for "take it
// out of the plan". text reads like "move Senso-ji to Friday".

// The name of the browser event that asks the plan to show a day. The trip
// page sends it when the "next step" line about a suggestion is tapped:
//   window.dispatchEvent(new CustomEvent(SHOW_DAY_EVENT, { detail: { dayIndex, suggestionId } }))
// and the plan listens for it and brings that day (and the suggestion) into view.
export const SHOW_DAY_EVENT = "plan-it:show-day";

// "move Senso-ji to Friday" -> "moving Senso-ji to Friday"
function asDoing(text) {
  return String(text || "")
    .replace(/^move /, "moving ")
    .replace(/^add /, "adding ")
    .replace(/^take /, "taking ");
}

// The one line the trip page shows about suggestions, for the person looking:
//   the organizer  "Maya suggested moving Senso-ji to Friday. See it on the calendar."
//   a member       "You suggested moving Senso-ji to Friday. Waiting for Alex."
// Returns { id, text, dayIndex, count } for the newest suggestion that
// concerns them, or null when there is none. `count` is how many are open
// for them in all. `organizer` is the organizer's name.
export function suggestionLine(trip, me, organizer) {
  const all = trip.suggestions || [];
  const mine = me === organizer ? all : all.filter((s) => s.member === me);
  if (!me || mine.length === 0) return null;
  const latest = mine[mine.length - 1];
  const text = me === organizer
    ? `${latest.member} suggested ${asDoing(latest.text)}. See it on the calendar.`
    : `You suggested ${asDoing(latest.text)}. Waiting for ${organizer}.`;
  return { id: latest.id, text, dayIndex: latest.dayIndex, count: mine.length };
}
