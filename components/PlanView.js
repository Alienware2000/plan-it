"use client";

// The organizer's Plan view: a button that builds the itinerary, then the
// result as a timeline beside a live map and a calendar (see PlanBoard).
//
// This file holds everything that changes the plan. Each change is one call
// to the server, then a refresh:
//   move, moveTo, resize   dragging a stop (the server may refuse, with the reason)
//   place, edit, create, duplicate, remove   from a stop's details card and the event form
//   setLeg                 how the group travels between two stops
//   feedback               a member's answer to "Enjoyed?"
//   suggest, approve, decline   members suggest, the organizer decides
// The organizer has the final say: a change is only refused for a hard fact
// (the place is closed then, or the stop is a locked reservation), and the
// reason is always shown.

import { useEscape } from "@/lib/use-escape";
import { useEffect, useState } from "react";
import { formatSpan, formatTime, isIdea, organizerOf } from "@/lib/cards";
import { planFor } from "@/lib/going";
import { countDays, daysFromCards, findConflicts, isFixed } from "@/lib/itinerary";
import { listNames } from "@/lib/people";
import { SHOW_DAY_EVENT, suggestionLine } from "@/lib/suggestions";
import { MODE_LABELS } from "@/lib/travel";
import EventForm from "./EventForm";
import { LockIcon, PlusIcon, UndoIcon } from "./Icons";
import PhotoFan from "./PhotoFan";
import PlanBoard from "./PlanBoard";
import PlanExport from "./PlanExport";
import StopDetails, { KindIcon } from "./StopDetails";

const STAGES = ["Grouping by neighborhood…", "Checking opening hours…", "Timing each day…"];

// Pricing is not decided yet, so the "Unlock this trip" checkout is hidden.
// Set this to true to show it again (it only ever links to Stripe's own page).
const SHOW_PRICING = false;

// `cards` is every card on the trip: the ideas, and also the custom events,
// stays, flights and duplicates that only live on the plan.
// `messages` (the group chat) and `activity` (who has seen what) come along
// for the parts of the plan that need them.
export default function PlanView({ trip, cards, messages = [], activity = {}, me, checkoutUrl, onChanged, onOpenVote, onAddIdea }) {
  // The organizer builds and changes the plan. Everyone else only looks at it.
  const organizer = organizerOf(trip);
  const canEdit = me === organizer;
  const [building, setBuilding] = useState(false);
  const [stage, setStage] = useState(0);      // which step of the build to name on the button
  const [fresh, setFresh] = useState(false);  // true just after a build, so the days animate in
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);   // short message after a change: { text, undo }
  const [adding, setAdding] = useState(false); // the "Add event" form, before the first plan
  const [openId, setOpenId] = useState(null);  // before the first plan: the fixed stop whose details are open
  const [editing, setEditing] = useState(false); // ... and whether its edit form is open
  const [everything, setEverything] = useState(false); // a friend looking at the stops they are not going to as well
  const [confirming, setConfirming] = useState(false); // the "Remake the plan from votes?" question
  useEscape(() => setConfirming(false), confirming);

  async function generate() {
    const again = Boolean(trip.planned_at);
    // Where every card is right now, so a rebuild can be taken back with Undo.
    const before = cards.map((card) => ({
      id: card.id, status: card.status, day_index: card.day_index, start_min: card.start_min,
      travel_min: card.travel_min, pinned_min: card.pinned_min, plan_note: card.plan_note,
    }));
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
      if (again) say("The plan is remade from the votes. Reservations, events, stays and flights stayed where they were.", () => putBack(before), true);
    } catch (problem) {
      setError(problem.message || "The plan could not be built. Try again.");
    } finally {
      setBuilding(false);
    }
  }

  // Undo for a rebuild: every card goes back to the day and time it had before.
  //   before  the list `generate` kept, one entry per card
  async function putBack(before) {
    try {
      const response = await fetch(`/api/trips/${trip.id}/itinerary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member: me, restore: before }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onChanged();
      say("The plan is back the way it was before.");
    } catch (problem) {
      say(problem.message || "That could not be undone.");
    }
  }

  // While the plan is being built, the button names what the planner is doing.
  useEffect(() => {
    if (!building) return;
    const timer = setInterval(() => setStage((n) => Math.min(n + 1, STAGES.length - 1)), 700);
    return () => { clearInterval(timer); setStage(0); };
  }, [building]);

  // Shows a short message. `undo` (optional) is a function that takes the change back.
  // `long` keeps the message up longer, for a big change like a rebuild.
  function say(text, undo = null, long = false) {
    setNotice({ text, undo, long });
  }
  // A message goes away by itself, a little later if it offers Undo.
  useEffect(() => {
    if (!notice) return;
    const wait = notice.long ? 15000 : notice.undo ? 8000 : 5000;
    const timer = setTimeout(() => setNotice(null), wait);
    return () => clearTimeout(timer);
  }, [notice]);

  // A change in words for the person reading it: to Maya, "Maya's suggestion" is "your suggestion".
  const toMe = (text) => String(text || "").replace(`${me}'s suggestion`, "your suggestion");

  // When someone else changes the plan, say who and what.
  const change = trip.last_change;
  const [seenChange, setSeenChange] = useState(change?.id);
  if (change && change.id !== seenChange) {
    setSeenChange(change.id);
    if (change.member !== me) setNotice({ text: `${change.member} ${toMe(change.text)}.`, undo: null });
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

  // ---------- changes from the details card, the event form and the travel chips ----------

  // Asks the server for one change, then refreshes. Answers { problem, result }.
  // `problem` is "" when it worked, or the reason it was refused, in words to
  // show the person. `result` is what the server sent back, for example the
  // time a stop was really given.
  async function askFor(path, body, method = "POST") {
    try {
      const response = await fetch(`/api/trips/${trip.id}/${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, member: me }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return { problem: result.error || "That did not work. Try again.", result };
      await onChanged();
      return { problem: "", result };
    } catch {
      return { problem: "That did not reach the server. Check your connection and try again.", result: {} };
    }
  }
  // The same, for the changes where only "did it work?" matters.
  const ask = async (path, body, method = "POST") => (await askFor(path, body, method)).problem;

  const weekdayOf = (dayIndex) =>
    new Date(Date.parse(`${trip.start_date}T12:00:00Z`) + dayIndex * 86400000).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

  // The time a stop was really given, in words: "3 PM", or when the place is
  // not open at the time that was asked for, "3 PM, not 4 PM: the closest time
  // that fits its opening hours". `got` is the start the server sent back.
  function timeGiven(asked, got) {
    const start = got ?? asked;
    if (asked == null || start === asked) return formatTime(start);
    return `${formatTime(start)}, not ${formatTime(asked)}: the closest time that fits its opening hours`;
  }

  // Puts a stop at a day, time and visit length (the Move control in the details card).
  async function place(cardId, { dayIndex, startMin, durationMin }) {
    const card = cards.find((c) => c.id === cardId);
    const { problem, result } = await askFor("stops", { cardId, dayIndex, startMin, durationMin }, "PATCH");
    if (!problem) say(`${card.name} is on ${weekdayOf(dayIndex)} at ${timeGiven(startMin, result.start)}.`, card.status === "scheduled" && !card.reserved ? undoFor(card) : null);
    return problem;
  }

  // Saves the edit form: time, description, guests, link, reservation.
  async function edit(body) {
    const card = cards.find((c) => c.id === body.cardId);
    const problem = await ask("stops", body, "PATCH");
    if (!problem && body.reserved !== undefined && Object.keys(body).length === 2) {
      say(body.reserved ? `${card.name} is locked. It stays put, and remaking the plan works around it.` : `${card.name} is unlocked. You can move it again.`);
    } else if (!problem) {
      say(`${body.name || card.name} is saved.`);
    }
    return problem;
  }

  // Adds a custom event, a stay or a flight.
  async function create(body) {
    const { problem, result } = await askFor("stops", body);
    if (!problem) {
      const lost = result.located === false && Boolean(body.location || body.flight?.from.name || body.flight?.to.name);
      say(lost ? `${body.name} is on the calendar, but not on the map: no address was found. Open it to add one.` : `${body.name} is on the plan.`, null, lost);
    }
    return problem;
  }

  // Adds the same place to the plan a second time.
  async function duplicate(cardId, dayIndex, startMin) {
    const card = cards.find((c) => c.id === cardId);
    const { problem, result } = await askFor("stops", { copyOf: cardId, dayIndex, startMin });
    if (!problem) say(`${card.name} is on ${weekdayOf(dayIndex)} too, at ${timeGiven(startMin, result.start)}.`);
    return problem;
  }

  // Takes a stop off the plan. An idea can be put back with Undo.
  async function remove(card) {
    const problem = await ask("stops", { cardId: card.id }, "DELETE");
    if (!problem) say(isIdea(card) ? `${card.name} is out of the plan.` : `${card.name} is deleted.`, isIdea(card) && !card.reserved ? undoFor(card) : null);
    return problem;
  }

  // "I am not going" and "I am going", for the person looking.
  async function going(card, yes) {
    const problem = await ask("going", { cardId: card.id, going: yes });
    if (!problem) {
      say(yes ? `You are going to ${card.name}.` : `You are not going to ${card.name}.${canEdit ? "" : " It is off your plan. The others still see it."}`,
        async () => { const again = await ask("going", { cardId: card.id, going: !yes }); say(again || `${card.name} is back the way it was.`); });
    }
    return problem;
  }

  // Changes how the group travels between two stops next to each other.
  async function setLeg(from, to, mode) {
    const problem = await ask("legs", { fromId: from.id, toId: to.id, mode });
    say(problem || `${MODE_LABELS[mode]} to ${to.name}. The stops after it were re-timed.`);
    return problem;
  }

  // A member's answer to "Enjoyed?" (null takes it back).
  async function feedback(cardId, answer) {
    const problem = await ask("feedback", { cardId, answer });
    if (problem) say(problem);
    return problem;
  }

  // ---------- suggestions: members suggest, the organizer decides ----------
  const suggestions = trip.suggestions || [];
  // The organizer sees every open suggestion; a member sees their own.
  const shownSuggestions = canEdit ? suggestions : suggestions.filter((s) => s.member === me);

  // A member suggests a day (and maybe a time), or taking a stop out (dayIndex null).
  async function suggestAt(cardId, dayIndex, atMinute = null) {
    const { problem, result } = await askFor("suggest", { cardId, dayIndex, atMinute });
    // A time the place is not open at is moved to the closest one that is, and the member is told.
    const got = result.suggestion?.startMin;
    const shifted = atMinute != null && got != null && got !== atMinute;
    if (!problem) say(`Sent to ${organizer}${shifted ? ` for ${timeGiven(atMinute, got)}` : ""}. It shows on the calendar as a dashed block.`);
    return problem;
  }

  // A member dropped a stop or an idea on the calendar: that is a suggestion for
  // that day and time. It answers false, so the block goes back to where it was
  // and the suggestion shows as a dashed block where it was dropped.
  async function suggestTo(cardId, dayIndex, atMinute) {
    const problem = await suggestAt(cardId, dayIndex, atMinute);
    if (problem) say(problem);
    return false;
  }

  // A member picked a day in the Suggest menu, or dragged a stop to a day.
  async function suggest(cardId, dayIndex) {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.status === "scheduled" ? card.day_index : null) === dayIndex) return;
    const problem = await suggestAt(cardId, dayIndex);
    if (problem) say(problem);
  }

  // The organizer approves: the server makes the change and clears the suggestion.
  async function approve(suggestion) {
    const problem = await ask("suggest", { approve: suggestion.id });
    if (!problem) say(`Done: ${suggestion.text}.`);
    return problem;
  }

  // The organizer declines, or the member takes their own suggestion back.
  async function decline(suggestion) {
    const problem = await ask("suggest", { dismiss: suggestion.id });
    if (!problem) say(canEdit ? `Declined ${suggestion.member}'s suggestion.` : "Your suggestion is withdrawn.");
    return problem;
  }

  // What this person may do to a stop. The details card offers what is here.
  let plan = {};
  if (canEdit) plan = { refresh: onChanged, say, place, edit, create, duplicate, remove, setLeg, feedback, going, approve, decline };
  else if (me) plan = { refresh: onChanged, say, feedback, going, suggestAt, decline };

  // Moves a card to another day (dayIndex) or out of the plan (null).
  async function move(cardId, dayIndex) {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.status === "scheduled" ? card.day_index : null) === dayIndex) return;
    say("Moving " + card.name);
    try {
      await send({ cardId, dayIndex });
      if (dayIndex === null) say(isIdea(card) ? `${card.name} is out of the plan.` : `${card.name} is deleted.`, isIdea(card) ? undoFor(card) : null);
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
          : `${card.name} starts at ${formatTime(result.start)}, the closest time it is open.`,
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
      // A longer visit may have to start earlier, so it still ends before the place closes.
      const earlier = result.start != null && result.start !== card.start_min ? `, from ${formatTime(result.start)} so it fits the opening hours` : "";
      say(`${card.name} now takes ${formatSpan(result.minutes)}${earlier}.`, async () => {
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

  // Votes are counted over the ideas only (not events, stays, flights or duplicates).
  const ideas = cards.filter(isIdea);
  const liked = ideas.filter((card) => card.likes.length > 0).length;

  // Who has voted, in one line. Someone with a like or a pass has started;
  // someone with an answer on every idea has finished. The line never says
  // "voted" for a person the trip page is still asking to vote.
  //   "2 of 3 have started voting. Priya hasn't yet."
  //   "All 4 have started voting. Maya and Jordan still have ideas left."
  //   "All 4 have voted on every idea."
  const votesOf = (name) => ideas.filter((card) => card.likes.includes(name) || card.skips.includes(name)).length;
  const everyone = trip.members.length;
  const waitingOn = trip.members.filter((name) => votesOf(name) === 0);
  const midway = trip.members.filter((name) => votesOf(name) > 0 && votesOf(name) < ideas.length);
  let whoVoted = everyone === 1 ? "You have voted on every idea." : `All ${everyone} have voted on every idea.`;
  if (everyone === 1 && votesOf(trip.members[0]) < ideas.length) {
    whoVoted = "You still have ideas left to vote on.";
  } else if (waitingOn.length > 0) {
    whoVoted = `${everyone - waitingOn.length} of ${everyone} have started voting. ${listNames(waitingOn)} ${waitingOn.length === 1 ? "hasn't" : "haven't"} yet.`;
  } else if (midway.length === everyone) {
    whoVoted = `All ${everyone} have started voting. Nobody has been through every idea yet.`;
  } else if (midway.length > 0) {
    whoVoted = `All ${everyone} have started voting. ${listNames(midway)} still ${midway.length === 1 ? "has" : "have"} ideas left.`;
  }

  // The stops that are already set by hand: stays, flights, events, reservations.
  const fixed = cards.filter(isFixed).sort((a, b) => a.day_index - b.day_index || a.start_min - b.start_min);
  const openCard = fixed.find((card) => card.id === openId) || null;

  // Before the first plan: explain what will happen and offer the button.
  if (!trip.planned_at) {
    return (
      <div className="plan-start">
        <PhotoFan cards={[...ideas].sort((a, b) => b.likes.length - a.likes.length)} />
        <h1>{canEdit ? "Ready when the votes are in" : "No plan yet"}</h1>
        <p>
          PLAN-IT takes the ideas the group liked most, puts places that are near each other
          on the same day, and times each day around opening hours and travel.
        </p>
        {ideas.length === 0 ? (
          <p className="plan-count">There are no ideas yet. Add some places and like a few, then make the plan.</p>
        ) : (
          <>
            <p className="plan-count">
              {liked} of {ideas.length} {ideas.length === 1 ? "idea has" : "ideas have"} at least one like, across {countDays(trip)} {countDays(trip) === 1 ? "day" : "days"}.
            </p>
            <p className="plan-count">{whoVoted}</p>
          </>
        )}
        {/* The stay, flights and reservations that are already set. The plan is built around them. */}
        {fixed.length > 0 && (
          <div className="event-fixed">
            <p>Already set. The plan is built around {fixed.length === 1 ? "it" : "these"}. Tap one {canEdit ? "to change or delete it" : "for its details"}:</p>
            <ul>
              {fixed.map((card) => (
                <li key={card.id}>
                  <button type="button" onClick={() => { setEditing(false); setOpenId(card.id); }} aria-label={`${card.name}. Open details.`}>
                    {card.reserved ? <LockIcon size={14} /> : <KindIcon card={card} size={14} />}
                    <b>{card.name}</b>
                    <span>{weekdayOf(card.day_index)}, {formatTime(card.start_min)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {/* The details of one of them, with Edit and Delete for the organizer, before any plan exists. */}
        {openCard && !editing && (
          <StopDetails key={openCard.id} card={openCard} trip={trip} days={daysFromCards(trip, cards)} me={me} canEdit={canEdit}
            plan={canEdit ? plan : {}} onEdit={canEdit ? () => setEditing(true) : undefined} onClose={() => setOpenId(null)} />
        )}
        {openCard && editing && (
          <EventForm trip={trip} days={daysFromCards(trip, cards)} card={openCard} stays={cards.filter((card) => card.kind === "stay")}
            onClose={() => setEditing(false)}
            onSave={async (body) => { const problem = await edit(body); if (!problem) setEditing(false); return problem; }} />
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {canEdit ? (
          <>
            <button className="btn" onClick={generate} disabled={building || liked === 0}>
              {building ? STAGES[stage] : "Make the plan"}
            </button>
            <button className="btn-quiet" onClick={() => setAdding(true)}><PlusIcon size={18} /> Add a stay, flight or event</button>
            {liked > 0 && waitingOn.length > 0 && (
              <p className="plan-later">You can make the plan now and remake it when more votes come in.</p>
            )}
            {liked === 0 && (ideas.length === 0
              ? <button className="btn-text" onClick={onAddIdea}>Add ideas first</button>
              : <button className="btn-text" onClick={onOpenVote}>Vote on ideas first</button>)}
            {adding && (
              <EventForm trip={trip} days={daysFromCards(trip, cards)} stays={cards.filter((card) => card.kind === "stay")}
                onClose={() => setAdding(false)}
                onSave={async (body) => { const problem = await create(body); if (!problem) setAdding(false); return problem; }} />
            )}
            {notice && <div className="toast" role="status"><span>{notice.text}</span></div>}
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

  // Friends see the stops they are going to. The organizer runs the plan, so sees all of it.
  const personal = canEdit || !me ? { cards, hidden: 0 } : planFor(me, trip, cards);
  const shown = everything ? cards : personal.cards;
  const days = daysFromCards(trip, shown);
  const bank = shown.filter((card) => card.status !== "scheduled");
  const stopCount = shown.length - bank.length;
  // The Export button (PDF, video, group chat). Everyone on the trip gets it.
  const exportButton = <PlanExport trip={trip} cards={shown} days={days} me={me} canEdit={canEdit} onPosted={onChanged} />;

  // What needs the organizer's eye: a clash on the plan, and suggestions waiting.
  const conflicts = findConflicts(days);
  const waiting = suggestionLine(trip, me, organizer);
  // Shows a day on the calendar (PlanBoard listens for this), pointing at a suggestion if one is named.
  const showDay = (dayIndex, suggestionId = null) =>
    window.dispatchEvent(new CustomEvent(SHOW_DAY_EVENT, { detail: { dayIndex, suggestionId } }));

  const head = (
    <>
      <div className="plan-head">
        <div>
          <h1>The plan</h1>
          <p>
            {stopCount} {stopCount === 1 ? "stop" : "stops"} over {days.length} {days.length === 1 ? "day" : "days"}. Tap a stop for its details.{" "}
            {canEdit
              ? "To change the plan, use Move, or drag a stop (on a phone, press and hold it on the calendar). A stop with a lock is a reservation and stays put."
              : `Want a change? Press Suggest, or drag a stop to a new time (on a phone, press and hold it on the calendar). ${organizer} is the organizer and decides.`}
          </p>
          <p className="plan-voted">{whoVoted}{canEdit && waitingOn.length > 0 ? " Remake it when more votes come in." : ""}</p>
          {personal.hidden > 0 && (
            <p className="plan-mine">
              {everything ? "This is everyone's plan." : `This is your plan. ${personal.hidden} ${personal.hidden === 1 ? "stop" : "stops"} you are not going to ${personal.hidden === 1 ? "is" : "are"} left out.`}{" "}
              <button type="button" className="btn-text" onClick={() => setEverything(!everything)}>{everything ? "Show only mine" : "Show everyone's"}</button>
            </p>
          )}
          {change && <p className="plan-last">Last change: {change.member === me ? `you ${change.text.replace(/^is not/, "are not")}` : `${change.member} ${toMe(change.text)}`}.</p>}
        </div>
        {canEdit ? (
          <div className="plan-actions">
            {exportButton}
            <button className="btn-quiet" onClick={() => setConfirming(true)} disabled={building} title="Plans the voted ideas again. Reservations, events, stays and flights stay where they are.">
              {building ? STAGES[stage] : "Remake from votes"}
            </button>
          </div>
        ) : (
          <div className="plan-actions">{exportButton}</div>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {/* A clash with a reservation, or two stops at once. Tapping it shows that day. */}
      {conflicts.length > 0 && (
        <button type="button" className="lock-warning lock-warning-top" onClick={() => showDay(conflicts[0].dayIndex)}>
          <b>{conflicts.length === 1 ? "1 clash to sort out." : `${conflicts.length} clashes to sort out.`}</b> {conflicts[0].text}
        </button>
      )}

      {/* Suggestions live on the calendar as dashed blocks. This one line says so and jumps there. */}
      {waiting && (
        <button type="button" className="ghost-line" onClick={() => showDay(waiting.dayIndex, waiting.id)}>
          <i aria-hidden="true" />
          <span>
            {canEdit
              ? `${waiting.count === 1 ? "1 suggestion is" : `${waiting.count} suggestions are`} waiting for you on the calendar.`
              : `Your suggestion is on the calendar, waiting for ${organizer}.`}
          </span>
          <b>Show</b>
        </button>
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
      <PlanBoard trip={trip} days={days} bank={bank} me={me} canEdit={canEdit} plan={plan} suggestions={shownSuggestions}
        onMove={canEdit ? move : me ? suggest : undefined} suggesting={!canEdit} onMoveTo={canEdit ? moveTo : me ? suggestTo : undefined} onResize={canEdit ? resize : undefined} head={head} fresh={fresh}>
        <details className="rules">
          <summary>What the buttons do</summary>
          <ul className="rules-buttons">
            <li><b>Play</b> moves along the map from stop to stop, so you can see how the trip goes.</li>
            {canEdit && <li><b>Add</b> puts in something nobody votes on: a stay, a flight, a booking.</li>}
            <li><b>{canEdit ? "Move" : "Suggest"}</b> {canEdit ? "puts a stop on another day, or takes it out of the plan." : `asks ${organizer} to change a stop. Nothing moves until they approve it.`}</li>
            <li><b>Save or share</b> makes a PDF or a video of the plan{canEdit ? ", posts it in the group chat here, or copies a link for people who are not on the trip. They can look but not change anything" : ""}. Friends who are coming use the trip link from Invite friends.</li>
            {canEdit && <li><b>Remake from votes</b> plans the ideas again using the latest votes. It asks first, and you can undo it.</li>}
            <li><b>Show</b> chooses what sits next to the map: the ideas that are not in the plan, or the calendar.</li>
          </ul>
        </details>
        <details className="rules">
          <summary>How this plan was made</summary>
          <ol>
            <li>Reservations, custom events, stays and flights are fixed points. They stay exactly where you put them, and everything else is planned around them.</li>
            <li>Ideas are ranked by likes. Ideas nobody liked stay out of the plan.</li>
            <li>Starting from the most liked, each idea joins the day whose other stops are closest to it, leaning towards emptier days so the trip stays even.</li>
            <li>Lunch starts between 11 and 2:30. Dinner starts any time from 5 PM and is over by 10 PM. Bars and karaoke start at 6 PM or later.</li>
            <li>Within a day, stops are put in the order with the least travel where every place is open when you arrive.</li>
            <li>Travel time is an estimate from the distance: short hops are walked, longer ones go by transit. Tap a travel chip to pick walk, transit, drive or bike for that leg. The choice is kept when the plan is remade.</li>
            <li>A day runs from {formatTime(trip.day_start)} to {formatTime(trip.day_end)}, holds at most six stops and two meals.</li>
            <li>Two stops swap days whenever that cuts the travel.</li>
            <li>Each day is scored by how much of it is spoken for: light, balanced or packed.</li>
            <li>These rules are for the planner, not for you. When you move a stop yourself it goes where you put it, and the stops in its way move later. A move is only refused when the place is closed then, or the stop is a locked reservation.</li>
            <li>A stop you placed keeps its time through later changes, until you remake the plan from votes. A reservation keeps it even then.</li>
          </ol>
        </details>
      </PlanBoard>
      {/* Remaking the plan replaces the changes made by hand, so it asks first. */}
      {confirming && (
        <div className="stop-detail-back" onPointerDown={(e) => { if (e.target === e.currentTarget) setConfirming(false); }}>
          <section className="stop-detail event-form" role="dialog" aria-modal="true" aria-label="Remake the plan from votes?">
            <header className="event-head"><h2>Remake the plan from votes?</h2></header>
            <p className="event-ask">The voted ideas are planned again from scratch. Stops you moved by hand go back to where the planner puts them. If it is not what you wanted, press Undo on the message that follows.</p>
            <p className="event-ask">Reservations, events, stays, flights and the ways you chose to travel stay exactly as they are.</p>
            <div className="event-actions">
              <button type="button" className="btn-quiet" onClick={() => setConfirming(false)}>Keep this plan</button>
              <button type="button" className="btn" onClick={() => { setConfirming(false); generate(); }}>Remake it</button>
            </div>
          </section>
        </div>
      )}
      {notice && (
        <div className={notice.undo ? "toast toast-act" : "toast"} role="status">
          <span>{notice.text}</span>
          {notice.undo && <button type="button" onClick={notice.undo}><UndoIcon size={16} /> Undo</button>}
        </div>
      )}
    </>
  );
}
