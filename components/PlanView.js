"use client";

// The Plan view: a button that builds the itinerary, then the result,
// day by day, with travel time between stops.

import { useState } from "react";
import { formatSpan, formatTime } from "@/lib/cards";
import { ambition, countDays, dayDate } from "@/lib/itinerary";
import { GroupRing } from "./People";

const AMBITION = {
  free: { label: "Free day", level: 0 },
  light: { label: "Light", level: 1 },
  balanced: { label: "Balanced", level: 2 },
  packed: { label: "Packed", level: 3 },
};

// Turns the saved cards back into days: each day's stops in time order, with totals.
function buildDays(trip, cards) {
  return Array.from({ length: countDays(trip) }, (_, index) => {
    const stops = cards
      .filter((card) => card.status === "scheduled" && card.day_index === index)
      .sort((a, b) => a.start_min - b.start_min);
    const travel = stops.reduce((sum, card) => sum + (card.travel_min || 0), 0);
    const busy = stops.reduce((sum, card) => sum + card.duration_min, 0) + travel;
    return {
      index,
      date: dayDate(trip.start_date, index),
      stops,
      travel,
      score: stops.length === 0 ? "free" : ambition(busy, trip),
    };
  });
}

function Day({ day, members }) {
  const score = AMBITION[day.score];
  const weekday = day.date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const monthDay = day.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <section className="day">
      <header className="day-head">
        <div>
          <h2>{weekday}</h2>
          <p>{monthDay}{day.stops.length > 0 && `, ${day.stops.length} ${day.stops.length === 1 ? "stop" : "stops"}`}{day.travel > 0 && `, ${formatSpan(day.travel)} of travel`}</p>
        </div>
        <div className="ambition" title="How much of the day is spoken for">
          <span className="ambition-meter" aria-hidden="true">
            {[1, 2, 3].map((n) => <i key={n} className={n <= score.level ? "on" : ""} />)}
          </span>
          {score.label}
        </div>
      </header>

      {day.stops.length === 0 ? (
        <p className="day-free">Nothing planned. Keep it open, or drag an idea in later.</p>
      ) : (
        <ol className="stops">
          {day.stops.map((card, i) => {
            const previous = day.stops[i - 1];
            // Time left over between arriving and the stop starting (waiting for a place to open).
            const spare = previous ? card.start_min - (previous.start_min + previous.duration_min) - card.travel_min : 0;
            return (
              <li key={card.id}>
                {previous && (
                  <p className="hop">
                    {formatSpan(card.travel_min)} travel
                    {spare >= 30 && `, then ${formatSpan(spare)} free`}
                  </p>
                )}
                <div className="stop">
                  <time>{formatTime(card.start_min)}</time>
                  <div className="stop-text">
                    <strong>{card.name}</strong>
                    <span>{[card.area, formatSpan(card.duration_min)].filter(Boolean).join(", ")}</span>
                  </div>
                  <GroupRing members={members} likes={card.likes} size={34} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function PlanView({ trip, cards, onGenerated, onOpenVote }) {
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setBuilding(true);
    setError("");
    try {
      const response = await fetch(`/api/trips/${trip.id}/itinerary`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onGenerated();
    } catch (problem) {
      setError(problem.message || "The plan could not be built. Try again.");
    } finally {
      setBuilding(false);
    }
  }

  const liked = cards.filter((card) => card.likes.length > 0).length;

  // Before the first plan: explain what will happen and offer the button.
  if (!trip.planned_at) {
    return (
      <div className="plan-start">
        <h1>Turn the votes into a plan</h1>
        <p>
          Plan-It takes the ideas the group liked most, puts places that are near each other
          on the same day, and times each day around opening hours and travel.
        </p>
        <p className="plan-count">
          {liked} of {cards.length} ideas have at least one like, across {countDays(trip)} days.
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-hi" onClick={generate} disabled={building || liked === 0}>
          {building ? <>Building the plan <span className="dots"><i /><i /><i /></span></> : "Generate itinerary"}
        </button>
        {liked === 0 && <button className="btn-text" onClick={onOpenVote}>Vote on ideas first</button>}
      </div>
    );
  }

  const days = buildDays(trip, cards);
  const left = cards.filter((card) => card.status !== "scheduled");
  const stopCount = cards.length - left.length;

  return (
    <div className="plan">
      <div className="plan-head">
        <div>
          <h1>The plan</h1>
          <p>{stopCount} stops over {days.length} days, built from the group&rsquo;s votes.</p>
        </div>
        <button className="btn-quiet" onClick={generate} disabled={building}>
          {building ? <>Rebuilding <span className="dots"><i /><i /><i /></span></> : "Rebuild from votes"}
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="days">
        {days.map((day) => <Day key={day.index} day={day} members={trip.members} />)}
      </div>

      {left.length > 0 && (
        <section className="left">
          <h2>Still in the bank</h2>
          <ul>
            {left.map((card) => (
              <li key={card.id}>
                <strong>{card.name}</strong>
                <span>{card.plan_note || "Added after the plan was built"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="rules">
        <summary>How this plan was made</summary>
        <ol>
          <li>Ideas are ranked by likes. Ideas nobody liked stay in the bank.</li>
          <li>Starting from the most liked, each idea joins the day whose other stops are closest to it.</li>
          <li>Within a day, stops are put in the order with the least travel where every place is open when you arrive.</li>
          <li>Travel time is estimated from distance: short hops are walked, longer ones count as a train ride.</li>
          <li>A day runs from {formatTime(trip.day_start)} to {formatTime(trip.day_end)}, holds at most six stops and two meals.</li>
          <li>Each day is scored by how much of it is spoken for: light, balanced or packed.</li>
        </ol>
      </details>
    </div>
  );
}
