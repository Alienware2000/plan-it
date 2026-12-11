"use client";

// The read-only plan that the share link opens: the same timeline and live
// map as the organizer sees, with no editing.

import { daysFromCards } from "@/lib/itinerary";
import { listNames } from "@/lib/people";
import { Avatar } from "./People";
import PlanBoard from "./PlanBoard";

export default function SharedPlan({ trip, cards }) {
  const days = daysFromCards(trip, cards);
  const format = (date) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

  const head = (
    <header className="shared-head">
      <span className="wordmark"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></span>
      <h1 className="display-xl">{trip.name}</h1>
      <p>{trip.destination}, {format(trip.start_date)} to {format(trip.end_date)}. {cards.length} stops the group voted for.</p>
      <div className="shared-people">
        <span>{trip.members.map((name) => <Avatar members={trip.members} key={name} name={name} size={28} />)}</span>
        Planned by {listNames(trip.members)}
      </div>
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
      <PlanBoard days={days} head={head} />
    </div>
  );
}
