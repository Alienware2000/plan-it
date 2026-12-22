"use client";

// The itinerary as a timeline: one section per trip day, each stop a calendar
// block with its time, name and photo, and the travel from the stop before it.
//
// Tapping a stop opens its details card (and flies the map to it). When
// `onMove` is given, stops can also be moved: drag one onto another day (or
// onto "Not in the plan") with a mouse, or use its "Move" menu on a phone.
// Without `onMove` the timeline is read-only.
//
// What each stop shows about itself:
//   a lock      it is a reservation (or a locked flight) and will not move
//   a bed, plane or calendar   it is a stay, a flight or a custom event
//   the travel chip above it   how the group gets there; the organizer taps it to change the way
//   a dashed row               a member's suggestion, where it would land
//   a red line                 a clash: two stops at once, or not enough time to get there

import { useState } from "react";
import { formatSpan, formatTime, isPlanOnly } from "@/lib/cards";
import { countStops, dayColor, dayTint } from "@/lib/itinerary";
import { legBetween, legText } from "@/lib/travel";
import { BedIcon, HeartIcon, LockIcon, PlayIcon, PlusIcon, StopIcon } from "./Icons";
import LegChip from "./LegChip";
import { KindIcon } from "./StopDetails";

const SCORE_LABELS = { free: "Free day", light: "Light", balanced: "Balanced", packed: "Packed" };

const located = (card) => card.lat != null && card.lng != null;

function weekdayName(date) {
  return date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

function PinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

// "15 min walk" or "25 min by transit": the travel saved on the plan for this
// leg, with the way the organizer chose (trip.legs) or the app's own guess.
export function hopText(previous, card, legs = null) {
  return legText(card.travel_min, legBetween(previous, card, legs).mode);
}

// Why an idea is not in the plan, in words ("" when there is nothing to say).
// The planner notes its reason on the card when it leaves one out (plan_note).
export function whyLeftOut(card) {
  const note = card.plan_note || "";
  if (note === "Location not confirmed") return "Left out: we could not find it on the map. Tap to add its address.";
  if (note === "Days are full") return "Left out: the days were full.";
  if (note === "Closed on every day of the trip") return "Left out: it is closed on every day of the trip.";
  if (note === "Too long for its opening hours") return "Left out: the visit is longer than its opening hours.";
  return note;
}

// The "Move" menu on a stop or bank idea. A plain <select>, so phones show
// their own picker.
// With `suggesting`, the same menu sends a suggestion to the organizer instead.
export function MoveMenu({ card, days, onMove, suggesting }) {
  // Taking an event, stay, flight or duplicate off the plan deletes it; an idea goes back to the list.
  let out = "Take out of the plan";
  if (!suggesting && isPlanOnly(card)) out = "Delete";
  return (
    <select
      className={suggesting ? "move move-suggest" : "move"}
      aria-label={`${suggesting ? "Suggest a change to" : card.status === "scheduled" ? "Move" : "Add"} ${card.name}`}
      value=""
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => onMove(card.id, event.target.value === "bank" ? null : Number(event.target.value))}
    >
      <option value="" disabled>{suggesting ? "Suggest" : card.status === "scheduled" ? "Move" : "Add"}</option>
      {days
        .filter((day) => !(card.status === "scheduled" && card.day_index === day.index))
        .map((day) => <option key={day.index} value={day.index}>To {weekdayName(day.date)}</option>)}
      {card.status === "scheduled" && <option value="bank">{out}</option>}
    </select>
  );
}

function Day({ day, days, onMove, suggesting, drag, board }) {
  const monthDay = day.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const isTarget = drag && drag.over === day.index && drag.card.day_index !== day.index;
  const canPlay = day.stops.filter(located).length > 1;
  // How many stops the day has, counted the same way as the PDF and the plan's own total.
  const stopCount = countStops(day);
  const playing = board.playing === day.index;
  const ghosts = (board.ghosts || []).filter((ghost) => ghost.dayIndex === day.index);
  const conflicts = (board.conflicts || []).filter((conflict) => conflict.dayIndex === day.index);
  // The stops and the suggestions together, in time order.
  const rows = [
    ...day.stops.map((card, i) => ({ at: card.start_min, card, previous: day.stops[i - 1] })),
    ...ghosts.map((ghost) => ({ at: ghost.startMin - 0.5, ghost })),
  ].sort((a, b) => a.at - b.at);

  return (
    <section
      className={["day", isTarget && "day-target", board.focusDay === day.index && "day-focus"].filter(Boolean).join(" ")}
      data-day={day.index}
      style={{ "--day": dayColor(day.index), "--tint": dayTint(day.index) }}
      onDragOver={drag ? (event) => { event.preventDefault(); drag.setOver(day.index); } : undefined}
      onDrop={drag ? (event) => { event.preventDefault(); drag.drop(day.index); } : undefined}
    >
      <header className="day-head">
        <div>
          <h2>{weekdayName(day.date)}</h2>
          <p>{monthDay}{stopCount > 0 && `, ${stopCount} ${stopCount === 1 ? "stop" : "stops"}`}{day.travel > 0 && <span className="day-travel">, {formatSpan(day.travel)} of travel</span>}</p>
        </div>
        <div className="day-tools">
          <span className="score" title="How much of the day is spoken for">{SCORE_LABELS[day.score]}</span>
          {board.add && (
            <button className="play" aria-label={`Add a stay, flight or booking on ${weekdayName(day.date)}`} title="Add a stay, flight or booking" onClick={() => board.add(day.index)}><PlusIcon size={16} /> <span>Add</span></button>
          )}
          {canPlay && (
            <button className={playing ? "play on" : "play"} aria-label={playing ? "Stop playing" : `Play ${weekdayName(day.date)} on the map`} title={playing ? "Stop" : "Watch this day on the map, stop by stop"} onClick={() => (playing ? board.stopPlaying() : board.play(day))}>
              {playing ? <><StopIcon size={16} /> <span>Stop</span></> : <><PlayIcon size={16} /> <span>Play</span></>}
            </button>
          )}
        </div>
      </header>

      {/* Where the group is sleeping that night. */}
      {(day.stays || []).map((stay) => (
        <button key={stay.id} type="button" className="event-stay" onClick={() => board.open?.(stay)}>
          <BedIcon size={16} />
          <span>
            {stay.day_index === day.index ? `Check in ${formatTime(stay.start_min)}` : "Staying at"} <b>{stay.name}</b>
          </span>
        </button>
      ))}

      {rows.length === 0 ? (
        <p className="day-free">{onMove && !suggesting ? "Nothing planned. Keep it open, or move an idea here." : "Nothing planned. A free day."}</p>
      ) : (
        <ol className="stops">
          {rows.map(({ card, previous, ghost }) => {
            // A suggestion: a dashed row where the stop would land.
            if (ghost) {
              return (
                <li key={`ghost-${ghost.id}`}>
                  <button type="button" id={`ghost-${ghost.id}`} className={board.ghostId === ghost.id ? "ghost-row on" : "ghost-row"} onClick={() => board.openGhost(ghost)}>
                    <i className="day-dot" />
                    <span className="stop-text">
                      <time>{ghost.remove ? "Take out?" : `${formatTime(ghost.startMin)} to ${formatTime(ghost.startMin + ghost.durationMin)}`}</time>
                      <strong>{ghost.card.name}</strong>
                      <span>{ghost.suggestion.member === board.me ? "You suggested this. Tap to take it back." : `${ghost.suggestion.member} suggested this. Tap to ${suggesting ? "see it" : "answer"}.`}</span>
                    </span>
                  </button>
                </li>
              );
            }

            // Time left over between arriving and the stop starting (waiting for a place to open).
            const spare = previous ? card.start_min - (previous.start_min + previous.duration_min) - card.travel_min : 0;
            const locked = Boolean(card.reserved);
            const movable = onMove && !locked;
            const clash = conflicts.filter((conflict) => conflict.ids[1] === card.id);
            const classes = ["stop", movable && "stop-movable", locked && "lock-stop", clash.length > 0 && "lock-clash", board.activeId === card.id && "on", board.changed?.[card.id] && `just-${board.changed[card.id]}`, drag && drag.card.id === card.id && "stop-lifted"].filter(Boolean).join(" ");
            return (
              <li key={card.id}>
                {previous && (card.travel_min > 0 || spare >= 30) && (
                  <p className="hop">
                    {card.travel_min > 0
                      ? <LegChip from={previous} to={card} legs={board.legs} minutes={card.travel_min} onPick={board.setLeg ? (mode) => board.setLeg(previous, card, mode) : undefined} />
                      : null}
                    {spare >= 30 && <span>{card.travel_min > 0 ? ", then " : ""}{formatSpan(spare)} free</span>}
                  </p>
                )}
                {clash.map((conflict) => <p key={conflict.ids.join()} className="lock-warning" role="alert">{conflict.text}</p>)}
                <div
                  id={`stop-${card.id}`}
                  className={classes}
                  role="button"
                  tabIndex={0}
                  aria-label={`${card.name}, ${formatTime(card.start_min)}${locked ? ", locked" : ""}. Open details.`}
                  onClick={() => board.open(card)}
                  onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) board.open(card); }}
                  onMouseEnter={() => board.setHoverId(card.id)}
                  onMouseLeave={() => board.setHoverId(null)}
                  draggable={Boolean(movable)}
                  onDragStart={movable ? (event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.id); drag.start(card); } : undefined}
                  onDragEnd={movable ? drag.end : undefined}
                >
                  <i className="day-dot" />
                  <div className="stop-text">
                    <time>
                      {locked && <LockIcon size={12} />}
                      {formatTime(card.start_min)} to {formatTime(card.start_min + card.duration_min)}
                    </time>
                    <strong><KindIcon card={card} size={15} /> {card.name}</strong>
                    <span>{[card.area, formatSpan(card.duration_min), locked && (card.kind === "flight" ? "locked" : "reserved")].filter(Boolean).join(", ")}</span>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {card.image_url ? <img className="stop-photo" src={card.image_url} alt="" loading="lazy" draggable={false} /> : <span className="stop-photo event-nophoto"><KindIcon card={card} size={20} /></span>}
                  {movable && <MoveMenu card={card} days={days} onMove={onMove} suggesting={suggesting} />}
                  {onMove && locked && <span className="lock-badge" title="Locked. Unlock it in the details to move it."><LockIcon size={16} /></span>}
                  {!onMove && !isPlanOnly(card) && <span className="stop-likes" title={`${card.likes.length} likes`}><HeartIcon size={16} filled /> {card.likes.length}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function PlanDays({ days, bank = [], onMove, suggesting, board }) {
  const [dragCard, setDragCard] = useState(null); // the card being dragged
  const [over, setOver] = useState(undefined);    // the day index under the pointer, or "bank"

  const drag = onMove && {
    card: dragCard || {},
    over: dragCard ? over : undefined,
    setOver,
    start: (card) => setDragCard(card),
    end: () => { setDragCard(null); setOver(undefined); },
    drop: (target) => {
      if (dragCard) onMove(dragCard.id, target);
      setDragCard(null);
      setOver(undefined);
    },
  };

  return (
    <>
      <div className="days">
        {days.map((day) => <Day key={day.index} day={day} days={days} onMove={onMove} suggesting={suggesting} drag={drag} board={board} />)}
      </div>

      {/* This button sits above the ideas that are not in the plan. */}
      {board.add && (
        <button type="button" className="btn-quiet event-add" onClick={() => board.add()}><PlusIcon size={18} /> Add a stay, flight or booking</button>
      )}

      {onMove && (bank.length > 0 || dragCard) && (
        <section
          className={drag.over === "bank" && dragCard?.status === "scheduled" ? "left day-target" : "left"}
          onDragOver={(event) => { event.preventDefault(); setOver("bank"); }}
          onDrop={(event) => { event.preventDefault(); drag.drop(null); }}
        >
          <h2>Not in the plan</h2>
          {bank.length === 0 && <p className="day-free">Drop a stop here to take it out of the plan.</p>}
          <ul>
            {bank.map((card) => (
              <li
                key={card.id}
                className="stop-movable"
                draggable
                onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.id); drag.start(card); }}
                onDragEnd={drag.end}
              >
                <button type="button" className="stop-text event-open" onClick={() => board.open(card)}>
                  <strong>{card.name}</strong>
                  <span>{whyLeftOut(card) || "Added after the plan was built"}</span>
                </button>
                {board.tryOnMap && card.lat != null && (
                  <button className="idea-pin" onClick={() => board.tryOnMap(card.id)} aria-label={`See ${card.name} on the map`} title="See on the map"><PinIcon /></button>
                )}
                <MoveMenu card={card} days={days} onMove={onMove} suggesting={suggesting} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
