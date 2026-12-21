// Saving a change to the plan. Server only (it writes to the database).
//
// lib/itinerary.js works out what a change does to the days; the functions
// here ask it, then save the answer. The routes for moving a stop, editing
// one, approving a suggestion and so on all go through these, so every way
// of changing the plan behaves the same.
//
// Each returns { ok: true, ... } or { ok: false, reason } with the reason in
// words for the organizer. Nothing is saved when it is refused.

import { isPlanOnly } from "./cards.js";
import { deleteCard, saveMove, saveSuggestions, updateCard } from "./db.js";
import { isFixed, moveCard, moveCardToTime, placeCard } from "./itinerary.js";

// Moves a card to another day, to a day and time, or out of the plan.
//   toDay     0 = first day; null takes it out of the plan
//   atMinute  minutes after midnight, or null to let the day be re-timed
// Returns { ok, start, toBank, deleted }.
export async function applyMove(trip, cards, cardId, toDay, atMinute = null) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That stop is no longer in the trip." };
  const timed = toDay !== null && atMinute !== null;
  const result = timed ? moveCardToTime(trip, cards, cardId, toDay, atMinute) : moveCard(trip, cards, cardId, toDay);
  if (!result.ok) return result;

  // A custom event, stay, flight or duplicate is not an idea, so taking it
  // off the plan deletes it. An idea goes back to "Not in the plan".
  if (result.toBank && isPlanOnly(card)) {
    await saveMove(result.days, null);
    await deleteCard(cardId);
    await forgetSuggestionsFor(trip, cardId);
    return { ok: true, toBank: true, deleted: true, start: null };
  }

  // A stop put at a time keeps it (it is pinned). Moved without a time, it forgets its pin.
  const keepsTime = timed || isFixed(card);
  await saveMove(result.days, result.toBank ? cardId : null, { cardId, minute: keepsTime ? result.start : null });
  if (keepsTime && !result.toBank) {
    await updateCard(cardId, { status: "scheduled", day_index: toDay, start_min: result.start });
  }
  return { ok: true, toBank: result.toBank, deleted: false, start: result.start ?? null };
}

// Puts a stop at an exact day, time and length (the details card, a new
// event, a duplicate, a block made longer). The stops in its way move later.
//   place  { dayIndex, startMin, durationMin? }
// Returns { ok, start, minutes }.
export async function applyPlacement(trip, cards, cardId, place) {
  const result = placeCard(trip, cards, cardId, place);
  if (!result.ok) return result;
  await saveMove(result.days, null);
  // The stop itself, said outright (a stay over several nights is not in any day's list).
  await updateCard(cardId, {
    status: "scheduled", day_index: place.dayIndex, start_min: result.start, duration_min: result.minutes,
    pinned_min: result.start, plan_note: null,
  });
  return { ok: true, start: result.start, minutes: result.minutes };
}

// Takes a stop off the plan from its details card. Unlike a drag, this works
// on a reservation too: choosing Delete is the organizer saying so.
// Returns { ok, deleted } (deleted = it was not an idea, so it is gone).
export async function applyRemove(trip, cards, cardId) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That stop is no longer in the trip." };
  const unlocked = cards.map((c) => (c.id === cardId ? { ...c, reserved: false } : c));
  const result = moveCard(trip, unlocked, cardId, null);
  if (!result.ok) return result;
  await saveMove(result.days, isPlanOnly(card) ? null : cardId);
  if (isPlanOnly(card)) await deleteCard(cardId);
  else await updateCard(cardId, { reserved: false, pinned_min: null });
  await forgetSuggestionsFor(trip, cardId);
  return { ok: true, deleted: isPlanOnly(card) };
}

// Drops any open suggestions about a card that has left the plan.
async function forgetSuggestionsFor(trip, cardId) {
  const all = trip.suggestions || [];
  const kept = all.filter((s) => s.cardId !== cardId);
  if (kept.length !== all.length) await saveSuggestions(trip.id, kept);
}
