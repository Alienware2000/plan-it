// The read-only share page: /s/<shareId>. Shows the plan, with no way to
// change it. The share id is different from the trip id, so this link cannot
// be turned into an edit link.

import { notFound } from "next/navigation";
import SharedPlan from "@/components/SharedPlan";
import { getTripByShareId, listCards } from "@/lib/db";

export const dynamic = "force-dynamic"; // always show the latest plan

export default async function SharePage({ params }) {
  const { shareId } = await params;
  const trip = await getTripByShareId(shareId);
  if (!trip) notFound();

  const cards = (await listCards(trip.id)).filter((card) => card.status === "scheduled");
  // Only pass along what the page shows. The trip's own id stays on the server.
  const shown = {
    name: trip.name, destination: trip.destination, members: trip.members, organizer: trip.organizer,
    start_date: trip.start_date, end_date: trip.end_date, day_start: trip.day_start, day_end: trip.day_end,
    legs: trip.legs || {}, // the travel mode chosen between two stops
  };
  return <SharedPlan trip={shown} cards={cards} />;
}
