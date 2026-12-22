// POST /api/trips/:tripId/suggest  a member suggests a change to the plan.
//
// Members cannot change the plan themselves. They suggest a change, and the
// organizer approves it (the change is then made) or declines it. An open
// suggestion shows on the calendar as a dashed "ghost" block where it would land.
//
// Body, one of:
//   { cardId, dayIndex, atMinute?, member }   suggest moving a card to a day (0 = first
//                                  day), optionally at a time, or out of the plan (dayIndex null)
//   { approve: id, member }        the organizer accepts: the change is made
//   { dismiss: id, member }        remove a suggestion: the organizer can remove
//                                  any (decline), a member only their own (withdraw)
//
// A saved suggestion is { id, member, cardId, dayIndex, startMin, durationMin, timed, text, at }.
// startMin is when the stop would start that day (null for "take it out").

import { formatTime, organizerOf } from "@/lib/cards";
import { getTrip, listCards, noteChange, saveSuggestions } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { checkMember } from "@/lib/organizer";
import { countDays, dayDate, moveCard, moveCardToTime } from "@/lib/itinerary";
import { applyMove } from "@/lib/plan-changes";

export async function POST(request, { params }) {
  const { tripId } = await params;
  const body = await readBody(request);
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const member = String(body.member || "");
  const refused = await checkMember(trip, member);
  if (refused) return refused;
  const organizer = organizerOf(trip);
  const suggestions = trip.suggestions || [];

  if (body.dismiss) {
    const gone = suggestions.find((s) => s.id === body.dismiss && (member === organizer || s.member === member));
    if (!gone) return json({ ok: true });
    await saveSuggestions(tripId, suggestions.filter((s) => s !== gone));
    // Tell the other side: the member hears of a decline, the organizer of a withdrawal.
    await noteChange(tripId, member, gone.member === member ? `took back the suggestion to ${gone.text}` : `declined ${gone.member}'s suggestion to ${gone.text}`);
    return json({ ok: true });
  }

  // The organizer approves: make the change, then clear the suggestion.
  if (body.approve) {
    if (member !== organizer) return problem(`Only ${organizer} can approve a suggestion.`, 403);
    const suggestion = suggestions.find((s) => s.id === body.approve);
    if (!suggestion) return problem("That suggestion is no longer open.", 404);
    const cards = await listCards(tripId);
    const result = await applyMove(trip, cards, suggestion.cardId, suggestion.dayIndex, suggestion.timed ? suggestion.startMin : null);
    if (!result.ok) return problem(result.reason, 409);
    await saveSuggestions(tripId, suggestions.filter((s) => s.id !== suggestion.id && !(result.deleted && s.cardId === suggestion.cardId)));
    await noteChange(tripId, member, `approved ${suggestion.member}'s suggestion to ${suggestion.text}`);
    return json({ ok: true, start: result.start });
  }

  const toDay = body.dayIndex === null || body.dayIndex === undefined ? null : Number(body.dayIndex);
  if (toDay !== null && !(Number.isInteger(toDay) && toDay >= 0 && toDay < countDays(trip))) {
    return problem("That day is not part of the trip.");
  }
  const cards = await listCards(tripId);
  const card = cards.find((c) => c.id === body.cardId);
  if (!card) return problem("That idea is not in this trip.", 404);
  const timed = toDay !== null && body.atMinute !== null && body.atMinute !== undefined && Number.isFinite(Number(body.atMinute));

  // A reservation or a locked flight has a fixed time, and a member cannot unlock it, so there is nothing to suggest.
  if (card.reserved && card.status === "scheduled") {
    return problem(card.kind === "flight" ? `${card.name} is locked in place. Its time is fixed.` : `${card.name} is a reservation. Its time is fixed.`, 409);
  }

  // Do not pass on a suggestion that could not work (the place is closed that day, or it is a locked reservation).
  const check = timed ? moveCardToTime(trip, cards, card.id, toDay, Number(body.atMinute)) : moveCard(trip, cards, card.id, toDay);
  if (!check.ok) return problem(check.reason, 409);
  if (toDay !== null && !timed && card.status === "scheduled" && card.day_index === toDay) return problem(`${card.name} is already on that day.`);

  const weekday = toDay === null ? "" : dayDate(trip.start_date, toDay).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  let text = `take ${card.name} out of the plan`;
  if (toDay !== null) text = `${card.status === "scheduled" ? "move" : "add"} ${card.name} to ${weekday}`;
  if (timed) text += ` at ${formatTime(check.start)}`;

  const suggestion = {
    id: Math.random().toString(36).slice(2, 10), member, cardId: card.id, dayIndex: toDay,
    startMin: toDay === null ? null : check.start ?? null, durationMin: card.duration_min, timed,
    text, at: new Date().toISOString(),
  };
  // One open suggestion per person per card: a new one replaces the old one.
  const kept = suggestions.filter((s) => !(s.member === member && s.cardId === card.id)).slice(-19);
  await saveSuggestions(tripId, [...kept, suggestion]);
  return json({ ok: true, suggestion });
}
