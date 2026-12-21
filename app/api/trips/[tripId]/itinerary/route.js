// POST /api/trips/:tripId/itinerary  builds the itinerary from the current
// votes and saves it. Running it again rebuilds it from scratch.
//
// Reservations, custom events, stays, flights and duplicates are fixed
// points: they stay exactly where they are, and the voted ideas are planned
// around them with time to travel. The travel modes the organizer chose
// (trip.legs) are used wherever the same two stops end up next to each other.
//
// Sent with { restore: [...] } it does the opposite: it puts every card back
// where it was before a rebuild. That is the Undo offered right after one.
// Each entry is { id, status, day_index, start_min, travel_min, pinned_min,
// plan_note }, the way the Plan tab remembered the card (see PlanView).

import { isIdea, organizerOf } from "@/lib/cards";
import { getTrip, listCards, noteChange, saveItinerary, updateCard } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";
import { generateItinerary, isFixed } from "@/lib/itinerary";

// A whole number, or nothing (a card that is not on the plan has no day or time).
const wholeOrNull = (value) => (Number.isInteger(value) ? value : null);

export async function POST(request, { params }) {
  const { tripId } = await params;
  const { member, restore } = await readBody(request).catch(() => ({}));
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  // Only the organizer builds the plan (going by the name they picked).
  if (member && member !== organizerOf(trip)) return problem(`Only ${organizerOf(trip)} can make the plan.`, 403);

  const all = await listCards(tripId);

  // Undo of a rebuild: put the cards back where they were.
  if (Array.isArray(restore)) {
    const onTrip = Object.fromEntries(all.map((card) => [card.id, card]));
    // (a card deleted since then is skipped, and nothing outside this trip is touched)
    const rows = restore.filter((row) => row && onTrip[row.id]);
    await Promise.all(rows.map((row) => {
      // A rebuild never moves a fixed point. It only re-counts the travel to it.
      if (isFixed(onTrip[row.id])) return updateCard(row.id, { travel_min: wholeOrNull(row.travel_min) ?? 0 });
      const scheduled = row.status === "scheduled" && Number.isInteger(row.day_index) && Number.isInteger(row.start_min);
      return updateCard(row.id, {
        status: scheduled ? "scheduled" : "idea",
        day_index: scheduled ? row.day_index : null,
        start_min: scheduled ? row.start_min : null,
        travel_min: scheduled ? wholeOrNull(row.travel_min) : null,
        pinned_min: scheduled ? wholeOrNull(row.pinned_min) : null,
        plan_note: typeof row.plan_note === "string" ? row.plan_note.slice(0, 300) : null,
      });
    }));
    await noteChange(tripId, member, "put the plan back the way it was before the rebuild");
    return json({ restored: rows.length });
  }

  const fixed = all.filter(isFixed);
  const cards = all.filter((card) => isIdea(card) && !isFixed(card));
  if (!cards.some((card) => card.likes.length > 0)) {
    return problem("Nobody has liked an idea yet. Vote on a few first.");
  }

  const plan = generateItinerary(trip, cards, { fixed, legs: trip.legs });
  await saveItinerary(tripId, plan);
  await noteChange(tripId, member, trip.planned_at ? "rebuilt the plan from votes" : "made the plan");
  return json({ plan });
}
