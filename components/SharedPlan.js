"use client";

// The read-only plan that the share link opens: calendar and map, no editing.

import { useState } from "react";
import { daysFromCards } from "@/lib/itinerary";
import PlanDays from "./PlanDays";
import PlanMap from "./PlanMap";

export default function SharedPlan({ trip, cards }) {
  const [show, setShow] = useState("calendar");
  const days = daysFromCards(trip, cards);
  const format = (date) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

  return (
    <div className="shared">
      <header className="shared-head">
        <span className="wordmark">Plan-It</span>
        <h1>{trip.name}</h1>
        <p>{trip.destination}, {format(trip.start_date)} to {format(trip.end_date)}. {cards.length} stops, planned by {trip.members.join(", ")}.</p>
        <div className="switch" role="group" aria-label="Show the plan as">
          <button className={show === "calendar" ? "on" : ""} onClick={() => setShow("calendar")}>Calendar</button>
          <button className={show === "map" ? "on" : ""} onClick={() => setShow("map")}>Map</button>
        </div>
      </header>

      {cards.length === 0 ? (
        <p className="day-free">This trip does not have a plan yet. Check back once the group has voted.</p>
      ) : show === "map" ? (
        <PlanMap days={days} />
      ) : (
        <PlanDays days={days} members={trip.members} />
      )}
    </div>
  );
}
