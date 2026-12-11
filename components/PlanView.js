"use client";

// The organizer's Plan view: a button that builds the itinerary, then the
// result as a calendar or a map. Stops can be moved between days, and the
// finished plan shared with a read-only link.

import { useState } from "react";
import { formatTime } from "@/lib/cards";
import { countDays, daysFromCards } from "@/lib/itinerary";
import { CheckIcon, LinkIcon } from "./Icons";
import PlanDays from "./PlanDays";
import PlanMap from "./PlanMap";

export default function PlanView({ trip, cards, checkoutUrl, onChanged, onOpenVote }) {
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");   // short message after a move
  const [show, setShow] = useState("calendar"); // "calendar" or "map"
  const [copied, setCopied] = useState(false);

  async function generate() {
    setBuilding(true);
    setError("");
    try {
      const response = await fetch(`/api/trips/${trip.id}/itinerary`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onChanged();
    } catch (problem) {
      setError(problem.message || "The plan could not be built. Try again.");
    } finally {
      setBuilding(false);
    }
  }

  // Moves a card to another day (dayIndex) or back to the bank (null).
  async function move(cardId, dayIndex) {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.status === "scheduled" ? card.day_index : null) === dayIndex) return;
    setNotice("Moving " + card.name);
    try {
      const response = await fetch(`/api/trips/${trip.id}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId, dayIndex }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onChanged();
      if (dayIndex === null) setNotice(`${card.name} is back in the bank`);
      else if (card.status === "scheduled") setNotice(`${card.name} moved. Both days were re-timed.`);
      else setNotice(`${card.name} added to the plan. That day was re-timed.`);
    } catch (problem) {
      setNotice(problem.message || "That move did not work. Try again.");
    }
    setTimeout(() => setNotice(""), 5000);
  }

  async function copyShareLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/s/${trip.share_id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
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

  const days = daysFromCards(trip, cards);
  const bank = cards.filter((card) => card.status !== "scheduled");
  const stopCount = cards.length - bank.length;

  return (
    <div className="plan">
      <div className="plan-head">
        <div>
          <h1>The plan</h1>
          <p>{stopCount} stops over {days.length} days. Drag a stop to another day, or use Move, to change it.</p>
        </div>
        <div className="plan-actions">
          <div className="switch" role="group" aria-label="Show the plan as">
            <button className={show === "calendar" ? "on" : ""} onClick={() => setShow("calendar")}>Calendar</button>
            <button className={show === "map" ? "on" : ""} onClick={() => setShow("map")}>Map</button>
          </div>
          <button className="btn-quiet" onClick={generate} disabled={building}>
            {building ? <>Rebuilding <span className="dots"><i /><i /><i /></span></> : "Rebuild from votes"}
          </button>
          <button className="btn" onClick={copyShareLink}>
            {copied ? <><CheckIcon size={18} /> Link copied</> : <><LinkIcon size={18} /> Share plan</>}
          </button>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {/* Checkout: just a link to Stripe's own payment page. No payment code lives in this app. */}
      {checkoutUrl && (
        <div className="unlock">
          <div>
            <strong>Happy with the plan?</strong>
            <span>Unlock it to keep it for the trip. One payment covers the whole group.</span>
          </div>
          <a className="btn btn-hi" href={checkoutUrl} target="_blank" rel="noreferrer">Unlock this trip, $12</a>
        </div>
      )}

      {show === "map" && <PlanMap days={days} />}
      {show === "calendar" && <PlanDays days={days} members={trip.members} bank={bank} onMove={move} />}

      <details className="rules">
        <summary>How this plan was made</summary>
        <ol>
          <li>Ideas are ranked by likes. Ideas nobody liked stay in the bank.</li>
          <li>Starting from the most liked, each idea joins the day whose other stops are closest to it.</li>
          <li>Within a day, stops are put in the order with the least travel where every place is open when you arrive.</li>
          <li>Travel time is estimated from distance: short hops are walked, longer ones count as a train ride.</li>
          <li>A day runs from {formatTime(trip.day_start)} to {formatTime(trip.day_end)}, holds at most six stops and two meals.</li>
          <li>Each day is scored by how much of it is spoken for: light, balanced or packed.</li>
          <li>When you move a stop, the days it left and joined are re-timed with the same rules.</li>
        </ol>
      </details>

      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  );
}
