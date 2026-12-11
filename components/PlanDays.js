"use client";

// The itinerary as a timeline: one section per trip day, each stop with its
// number (the same number as its pin on the map), time, photo, and the travel
// from the stop before it.
//
// Clicking a stop selects it, which flies the map to it. When `onMove` is
// given, stops can also be moved: drag one onto another day (or onto the
// bank) with a mouse, or use its "Move" menu on a phone. Without `onMove`
// the timeline is read-only.

import { useState } from "react";
import { formatSpan, formatTime } from "@/lib/cards";
import { SETTINGS, dayColor, distanceKm } from "@/lib/itinerary";
import { PlayIcon, StopIcon } from "./Icons";
import { GroupRing } from "./People";

const AMBITION = {
  free: { label: "Free day", level: 0 },
  light: { label: "Light", level: 1 },
  balanced: { label: "Balanced", level: 2 },
  packed: { label: "Packed", level: 3 },
};

const located = (card) => card.lat != null && card.lng != null;

function weekdayName(date) {
  return date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

// "15 min walk" or "25 min by train", using the same rule as the planner:
// short hops are walked, longer ones are a train ride.
function hopText(previous, card) {
  if (!located(previous) || !located(card)) return `${formatSpan(card.travel_min)} travel`;
  const walked = distanceKm(previous, card) < SETTINGS.walkUnderKm;
  return `${formatSpan(card.travel_min)} ${walked ? "walk" : "by train"}`;
}

// The "Move" menu on a stop or bank idea. A plain <select>, so phones show
// their own picker.
function MoveMenu({ card, days, onMove }) {
  return (
    <select
      className="move"
      aria-label={`Move ${card.name}`}
      value=""
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => onMove(card.id, event.target.value === "bank" ? null : Number(event.target.value))}
    >
      <option value="" disabled>Move</option>
      {days
        .filter((day) => !(card.status === "scheduled" && card.day_index === day.index))
        .map((day) => <option key={day.index} value={day.index}>To {weekdayName(day.date)}</option>)}
      {card.status === "scheduled" && <option value="bank">Back to the bank</option>}
    </select>
  );
}

function Day({ day, days, members, onMove, drag, board }) {
  const score = AMBITION[day.score];
  const monthDay = day.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const isTarget = drag && drag.over === day.index && drag.card.day_index !== day.index;
  const canPlay = day.stops.filter(located).length > 1;
  const playing = board.playing === day.index;

  return (
    <section
      className={["day", isTarget && "day-target", board.focusDay === day.index && "day-focus"].filter(Boolean).join(" ")}
      data-day={day.index}
      style={{ "--day": dayColor(day.index) }}
      onDragOver={drag ? (event) => { event.preventDefault(); drag.setOver(day.index); } : undefined}
      onDrop={drag ? (event) => { event.preventDefault(); drag.drop(day.index); } : undefined}
    >
      <header className="day-head">
        <div>
          <h2>{weekdayName(day.date)}</h2>
          <p>{monthDay}{day.stops.length > 0 && `, ${day.stops.length} ${day.stops.length === 1 ? "stop" : "stops"}`}{day.travel > 0 && `, ${formatSpan(day.travel)} of travel`}</p>
        </div>
        <div className="day-tools">
          <div className="ambition" title="How much of the day is spoken for">
            <span className="ambition-meter" aria-hidden="true">
              {[1, 2, 3].map((n) => <i key={n} className={n <= score.level ? "on" : ""} />)}
            </span>
            {score.label}
          </div>
          {canPlay && (
            <button className={playing ? "play on" : "play"} aria-label={playing ? "Stop playing" : `Play ${weekdayName(day.date)} on the map`} onClick={() => (playing ? board.stopPlaying() : board.play(day))}>
              {playing ? <><StopIcon size={14} /> <span>Stop</span></> : <><PlayIcon size={14} /> <span>Play the day</span></>}
            </button>
          )}
        </div>
      </header>

      {day.stops.length === 0 ? (
        <p className="day-free">{onMove ? "Nothing planned. Keep it open, or move an idea here." : "Nothing planned. A free day."}</p>
      ) : (
        <ol className="stops">
          {day.stops.map((card, i) => {
            const previous = day.stops[i - 1];
            // Time left over between arriving and the stop starting (waiting for a place to open).
            const spare = previous ? card.start_min - (previous.start_min + previous.duration_min) - card.travel_min : 0;
            const classes = ["stop", onMove && "stop-movable", board.activeId === card.id && "on"].filter(Boolean).join(" ");
            return (
              <li key={card.id}>
                {previous && (
                  <p className="hop">
                    {hopText(previous, card)}
                    {spare >= 30 && `, then ${formatSpan(spare)} free`}
                  </p>
                )}
                <div
                  id={`stop-${card.id}`}
                  className={classes}
                  role="button"
                  tabIndex={0}
                  aria-pressed={board.activeId === card.id}
                  onClick={() => board.pickStop(card, "list")}
                  onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) board.pickStop(card, "list"); }}
                  onMouseEnter={() => board.setHoverId(card.id)}
                  onMouseLeave={() => board.setHoverId(null)}
                  draggable={Boolean(onMove)}
                  onDragStart={onMove ? (event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.id); drag.start(card); } : undefined}
                  onDragEnd={onMove ? drag.end : undefined}
                >
                  <b className="stop-n">{i + 1}</b>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {card.image_url ? <img className="stop-photo" src={card.image_url} alt="" loading="lazy" draggable={false} /> : <span className="stop-photo" />}
                  <div className="stop-text">
                    <time>{formatTime(card.start_min)} to {formatTime(card.start_min + card.duration_min)}</time>
                    <strong>{card.name}</strong>
                    <span>{[card.area, formatSpan(card.duration_min)].filter(Boolean).join(", ")}</span>
                  </div>
                  {onMove ? <MoveMenu card={card} days={days} onMove={onMove} /> : <GroupRing members={members} likes={card.likes} size={34} />}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function PlanDays({ days, members, bank = [], onMove, board }) {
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
        {days.map((day) => <Day key={day.index} day={day} days={days} members={members} onMove={onMove} drag={drag} board={board} />)}
      </div>

      {onMove && (bank.length > 0 || dragCard) && (
        <section
          className={drag.over === "bank" && dragCard?.status === "scheduled" ? "left day-target" : "left"}
          onDragOver={(event) => { event.preventDefault(); setOver("bank"); }}
          onDrop={(event) => { event.preventDefault(); drag.drop(null); }}
        >
          <h2>Still in the bank</h2>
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
                <div className="stop-text">
                  <strong>{card.name}</strong>
                  <span>{card.plan_note || "Added after the plan was built"}</span>
                </div>
                <MoveMenu card={card} days={days} onMove={onMove} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
