"use client";

// The organizer's Plan view: a button that builds the itinerary, then the
// result as a timeline beside a live map (see PlanBoard). Stops can be moved
// between days, and the finished plan shared with a read-only link.

import { useEffect, useState } from "react";
import { formatSpan, formatTime, organizerOf } from "@/lib/cards";
import { countDays, daysFromCards } from "@/lib/itinerary";
import { LinkIcon, UndoIcon } from "./Icons";
import PhotoFan from "./PhotoFan";
import PlanBoard from "./PlanBoard";

const STAGES = ["Grouping by neighborhood…", "Checking opening hours…", "Timing each day…"];

// Pricing is not decided yet, so the "Unlock this trip" checkout is hidden.
// Set this to true to show it again (it only ever links to Stripe's own page).
const SHOW_PRICING = false;

export default function PlanView({ trip, cards, me, checkoutUrl, onChanged, onOpenVote }) {
  // The organizer builds and changes the plan. Everyone else only looks at it.
  const organizer = organizerOf(trip);
  const canEdit = me === organizer;
  const [building, setBuilding] = useState(false);
  const [stage, setStage] = useState(0);      // which step of the build to name on the button
  const [fresh, setFresh] = useState(false);  // true just after a build, so the days animate in
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);   // short message after a change: { text, undo }
  const [copied, setCopied] = useState(false);

  async function generate() {
    setBuilding(true);
    setError("");
    try {
      const response = await fetch(`/api/trips/${trip.id}/itinerary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member: me }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onChanged();
      setFresh(true);
      setTimeout(() => setFresh(false), 1200);
    } catch (problem) {
      setError(problem.message || "The plan could not be built. Try again.");
    } finally {
      setBuilding(false);
    }
  }

  // While the plan is being built, the button names what the planner is doing.
  useEffect(() => {
    if (!building) return;
    const timer = setInterval(() => setStage((n) => Math.min(n + 1, STAGES.length - 1)), 700);
    return () => { clearInterval(timer); setStage(0); };
  }, [building]);

  // Shows a short message. `undo` (optional) is a function that takes the change back.
  function say(text, undo = null) {
    setNotice({ text, undo });
  }
  // A message goes away by itself, a little later if it offers Undo.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? 8000 : 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  // When someone else changes the plan, say who and what.
  const change = trip.last_change;
  const [seenChange, setSeenChange] = useState(change?.id);
  if (change && change.id !== seenChange) {
    setSeenChange(change.id);
    if (change.member !== me) setNotice({ text: `${change.member} ${change.text}.`, undo: null });
  }

  // Sends one change to the plan and refreshes. Throws with the reason if it is refused.
  async function send(body) {
    const response = await fetch(`/api/trips/${trip.id}/move`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, member: me }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    await onChanged();
    return result;
  }

  // How to put a card back where it was before a change.
  function undoFor(card) {
    const back = card.status === "scheduled"
      ? { cardId: card.id, dayIndex: card.day_index, atMinute: card.start_min }
      : { cardId: card.id, dayIndex: null };
    return async () => {
      try {
        await send(back);
        // A stop that was not pinned before should not be pinned by the undo.
        if (card.status === "scheduled" && card.pinned_min == null) await send({ cardId: card.id, unpin: true });
        say(`${card.name} is back where it was.`);
      } catch (problem) {
        say(problem.message || "That could not be undone.");
      }
    };
  }

  // Moves a card to another day (dayIndex) or back to the bank (null).
  // ---------- suggestions: members suggest, the organizer decides ----------
  const suggestions = trip.suggestions || [];

  async function postSuggest(body) {
    const response = await fetch(`/api/trips/${trip.id}/suggest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, member: me }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "");
    await onChanged();
    return result;
  }

  // A member picked a day in the Suggest menu, or dragged a stop to a day.
  async function suggest(cardId, dayIndex) {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.status === "scheduled" ? card.day_index : null) === dayIndex) return;
    try {
      await postSuggest({ cardId, dayIndex });
      say(`Suggestion sent to ${organizer}.`);
    } catch (problem) {
      say(problem.message || "That suggestion did not send. Try again.");
    }
  }

  // The organizer accepts: the change is made, then the suggestion is cleared.
  async function accept(suggestion) {
    await move(suggestion.cardId, suggestion.dayIndex);
    await postSuggest({ dismiss: suggestion.id }).catch(() => {});
  }

  async function dismiss(suggestion) {
    await postSuggest({ dismiss: suggestion.id }).catch(() => say("That did not work. Try again."));
  }

  async function move(cardId, dayIndex) {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.status === "scheduled" ? card.day_index : null) === dayIndex) return;
    say("Moving " + card.name);
    try {
      await send({ cardId, dayIndex });
      if (dayIndex === null) say(`${card.name} is back in the bank.`, undoFor(card));
      else if (card.status === "scheduled") say(`${card.name} moved. Both days were re-timed.`, undoFor(card));
      else say(`${card.name} added to the plan. That day was re-timed.`, undoFor(card));
    } catch (problem) {
      say(problem.message || "That move did not work. Try again.");
    }
  }

  // Moves a stop to a day and time, from a drag on the calendar.
  // Answers true if it worked, so the calendar can put the block back if not.
  async function moveTo(cardId, dayIndex, atMinute) {
    const card = cards.find((c) => c.id === cardId);
    if (!card) return false;
    try {
      const result = await send({ cardId, dayIndex, atMinute });
      say(
        result.start === atMinute
          ? `${card.name} now starts at ${formatTime(result.start)}.`
          : `${card.name} starts at ${formatTime(result.start)}, the closest time that works.`,
        undoFor(card)
      );
      return true;
    } catch (problem) {
      say(problem.message || "That move did not work. Try again.");
      return false;
    }
  }

  // Makes a visit longer or shorter, from dragging the bottom of a calendar block.
  async function resize(cardId, durationMin) {
    const card = cards.find((c) => c.id === cardId);
    if (!card) return false;
    try {
      const result = await send({ cardId, durationMin });
      say(`${card.name} now takes ${formatSpan(result.minutes)}.`, async () => {
        try {
          await send({ cardId, durationMin: card.duration_min });
          say(`${card.name} is back to ${formatSpan(card.duration_min)}.`);
        } catch (problem) {
          say(problem.message || "That could not be undone.");
        }
      });
      return true;
    } catch (problem) {
      say(problem.message || "That change did not work. Try again.");
      return false;
    }
  }

  async function copyShareLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/s/${trip.share_id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const liked = cards.filter((card) => card.likes.length > 0).length;

  // "2 of 3 have voted. Priya hasn't yet." Anyone with a like or a pass has voted.
  const waitingOn = trip.members.filter((name) => !cards.some((card) => card.likes.includes(name) || card.skips.includes(name)));
  const names = waitingOn.length > 1 ? `${waitingOn.slice(0, -1).join(", ")} and ${waitingOn[waitingOn.length - 1]}` : waitingOn[0];
  const whoVoted = waitingOn.length === 0
    ? `All ${trip.members.length} have voted.`
    : `${trip.members.length - waitingOn.length} of ${trip.members.length} have voted. ${names} ${waitingOn.length === 1 ? "hasn't" : "haven't"} yet.`;

  // Before the first plan: explain what will happen and offer the button.
  if (!trip.planned_at) {
    return (
      <div className="plan-start">
        <PhotoFan cards={[...cards].sort((a, b) => b.likes.length - a.likes.length)} />
        <h1>{canEdit ? "Ready when the votes are in" : "No plan yet"}</h1>
        <p>
          PLAN-IT takes the ideas the group liked most, puts places that are near each other
          on the same day, and times each day around opening hours and travel.
        </p>
        <p className="plan-count">
          {liked} of {cards.length} ideas have at least one like, across {countDays(trip)} days.
        </p>
        <p className="plan-count">{whoVoted}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {canEdit ? (
          <>
            <button className="btn" onClick={generate} disabled={building || liked === 0}>
              {building ? STAGES[stage] : "Make the plan"}
            </button>
            {liked > 0 && waitingOn.length > 0 && (
              <p className="plan-later">You can make the plan now and rebuild when more votes come in.</p>
            )}
            {liked === 0 && <button className="btn-text" onClick={onOpenVote}>Vote on ideas first</button>}
          </>
        ) : (
          <>
            <p className="plan-waiting">{organizer} makes the plan once the votes are in. It will show up here.</p>
            <button className="btn-quiet" onClick={onOpenVote}>Vote on ideas</button>
          </>
        )}
      </div>
    );
  }

  const days = daysFromCards(trip, cards);
  const bank = cards.filter((card) => card.status !== "scheduled");
  const stopCount = cards.length - bank.length;

  const head = (
    <>
      <div className="plan-head">
        <div>
          <h1>The plan</h1>
          <p>
            {stopCount} stops over {days.length} days. Tap a stop to see it on the map.{" "}
            {canEdit ? "Drag it to another day, or use Move, to change the plan." : `${organizer} is the organizer and makes the changes. Use Suggest on a stop to propose one.`}
          </p>
          <p className="plan-voted">{whoVoted}{canEdit && waitingOn.length > 0 ? " Rebuild when more votes come in." : ""}</p>
          {change && <p className="plan-last">Last change: {change.member === me ? "you" : change.member} {change.text}.</p>}
        </div>
        {canEdit && (
          <div className="plan-actions">
            <button className="btn" onClick={copyShareLink}>
              <LinkIcon size={18} /> {copied ? "Copied" : "Copy share link"}
            </button>
            <button className="btn-quiet" onClick={generate} disabled={building}>
              {building ? STAGES[stage] : "Rebuild from votes"}
            </button>
          </div>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {/* Suggested changes. The organizer accepts or dismisses; a member sees their own. */}
      {(canEdit ? suggestions : suggestions.filter((s) => s.member === me)).length > 0 && (
        <ul className="suggestions" aria-label="Suggested changes">
          {(canEdit ? suggestions : suggestions.filter((s) => s.member === me)).map((s) => (
            <li key={s.id}>
              <span>
                <b>{canEdit ? `${s.member} suggests:` : "You suggested:"}</b> {s.text}.
                {!canEdit && ` Waiting for ${organizer}.`}
              </span>
              {canEdit && <button className="btn" onClick={() => accept(s)}>Approve</button>}
              <button className="btn-quiet" onClick={() => dismiss(s)}>{canEdit ? "Decline" : "Take back"}</button>
            </li>
          ))}
        </ul>
      )}

      {/* Checkout: just a link to Stripe's own payment page. No payment code lives in this app. */}
      {SHOW_PRICING && checkoutUrl && canEdit && (
        <div className="unlock">
          <div>
            <strong>Share this plan with the group and keep it updated. $12 covers everyone.</strong>
          </div>
          <a className="btn" href={checkoutUrl} target="_blank" rel="noreferrer" title="Share this plan with the group and keep it updated. $12 covers everyone.">Unlock this trip · $12</a>
        </div>
      )}
    </>
  );

  return (
    <>
      <PlanBoard days={days} bank={bank} onMove={canEdit ? move : me ? suggest : undefined} suggesting={!canEdit} onMoveTo={canEdit ? moveTo : undefined} onResize={canEdit ? resize : undefined} head={head} fresh={fresh}>
        <details className="rules">
          <summary>How this plan was made</summary>
          <ol>
            <li>Ideas are ranked by likes. Ideas nobody liked stay in the bank.</li>
            <li>Starting from the most liked, each idea joins the day whose other stops are closest to it, leaning towards emptier days so the trip stays even.</li>
            <li>Meals start at lunch (11:30 to 2) or dinner (6 to 9). Bars and karaoke start at 6 PM or later.</li>
            <li>Within a day, stops are put in the order with the least travel where every place is open when you arrive.</li>
            <li>Travel time is estimated from distance: short hops are walked, longer ones count as a train ride.</li>
            <li>A day runs from {formatTime(trip.day_start)} to {formatTime(trip.day_end)}, holds at most six stops and two meals.</li>
            <li>Two stops swap days whenever that cuts the travel.</li>
            <li>Each day is scored by how much of it is spoken for: light, balanced or packed.</li>
            <li>When you move a stop, the days it left and joined are re-timed with the same rules.</li>
            <li>When you drag a stop to a time on the calendar, it starts then if its opening hours and the other stops allow, and the stops after it shift. It keeps that time through later changes, until you rebuild from votes.</li>
          </ol>
        </details>
      </PlanBoard>
      {notice && (
        <div className={notice.undo ? "toast toast-act" : "toast"} role="status">
          <span>{notice.text}</span>
          {notice.undo && <button type="button" onClick={notice.undo}><UndoIcon size={16} /> Undo</button>}
        </div>
      )}
    </>
  );
}
