"use client";

// The read-only plan that the share link opens: the same timeline, calendar
// and live map as the organizer sees, with no editing. Tapping a stop opens
// its details. Stays, flights and custom events show too, a reservation has
// its lock, and each travel chip names the way the organizer chose.

import { daysFromCards } from "@/lib/itinerary";
import { listNames } from "@/lib/people";
import { Avatar } from "./People";
import PlanBoard from "./PlanBoard";
import PlanExport from "./PlanExport";

export default function SharedPlan({ trip, cards }) {
  const days = daysFromCards(trip, cards);
  const format = (date) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  // A one-day trip has one date: "July 1", not "July 1 to July 1".
  const dates = trip.start_date === trip.end_date ? format(trip.start_date) : `${format(trip.start_date)} to ${format(trip.end_date)}`;

  const head = (
    <header className="shared-head">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <span className="wordmark"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></span>
      <h1 className="display-xl">{trip.name}</h1>
      <p>{trip.destination}, {dates}. {cards.length} {cards.length === 1 ? "stop" : "stops"} over {days.length} {days.length === 1 ? "day" : "days"}.</p>
      <div className="shared-people">
        <span>{trip.members.map((name) => <Avatar members={trip.members} key={name} name={name} size={28} />)}</span>
        Planned by {listNames(trip.members)}
      </div>
      {/* Anyone with the link can save the plan as a PDF or a video. */}
      {cards.length > 0 && <PlanExport trip={trip} cards={cards} days={days} />}
    </header>
  );

  if (cards.length === 0) {
    return (
      <div className="shared shared-empty grain">
        {head}
        <p className="day-free">This trip does not have a plan yet. Check back once the group has voted.</p>
      </div>
    );
  }
  return (
    <div className="shared">
      <PlanBoard trip={trip} days={days} head={head} />
    </div>
  );
}
