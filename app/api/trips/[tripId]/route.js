// GET /api/trips/:tripId  everything a trip page needs, in one answer. The
// page asks for this every couple of seconds, which is how new cards, votes
// and messages show up without a refresh.
//
// Answers:
//   trip      the trip row. `legs` holds the travel mode chosen between two
//             stops. `has_owner` says whether it is saved to an account.
//   cards     every card, each with likes, skips and feedback ("Enjoyed?").
//             This includes custom events, stays, flights and duplicates:
//             use isIdea (lib/cards.js) to pick out the ones for the bank.
//   messages  the group chat, oldest first. kind is "chat" or "plan_update".
//   activity  what each member has done, by name:
//             { "Maya": { joined_at, last_seen_at, plan_seen_at, chat_read_at } }
//   you       { account, ownsTrip }: who is signed in on this browser (or
//             null), and whether this trip is theirs.

import { getAccount, ownsTrip } from "@/lib/auth";
import { getTrip, listActivity, listCards, listMessages } from "@/lib/db";
import { json, problem } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const { tripId } = await params;
  const trip = await getTrip(tripId);
  if (!trip) return problem("Trip not found", 404);
  const [cards, messages, activity, account] = await Promise.all([
    listCards(tripId), listMessages(tripId), listActivity(tripId), getAccount(),
  ]);
  // The owner's account id stays on the server. The page only needs to know
  // whether the trip has an owner, and whether that is the person looking.
  const { owner_account: owner, ...shown } = trip;
  return json({
    trip: { ...shown, has_owner: Boolean(owner) },
    cards,
    messages,
    activity,
    you: { account, ownsTrip: ownsTrip(trip, account) },
  });
}
