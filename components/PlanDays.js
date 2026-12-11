"use client";

// The calendar: one column per trip day, each stop with its time and the
// travel from the stop before it. Used by the organizer's Plan view and by
// the read-only share page.
//
// When `onMove` is given, stops can be moved: drag one onto another day (or
// onto the bank) with a mouse, or use its "Move" menu on a phone.
// Without `onMove` the calendar is read-only.

import { useState } from "react";
import { formatSpan, formatTime } from "@/lib/cards";
import { dayColor } from "@/lib/itinerary";
import { GroupRing } from "./People";

const AMBITION = {
  free: { label: "Free day", level: 0 },
  light: { label: "Light", level: 1 },
  balanced: { label: "Balanced", level: 2 },
  packed: { label: "Packed", level: 3 },
};

function weekdayName(date) {
  return date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

// The "Move" menu on a stop or bank idea. A plain <select>, so phones show
// their own picker.
function MoveMenu({ card, days, onMove }) {
  return (
    <select
      className="move"
      aria-label={`Move ${card.name}`}
      value=""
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

function Day({ day, days, members, onMove, drag }) {
  const score = AMBITION[day.score];
  const monthDay = day.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const isTarget = drag && drag.over === day.index && drag.card.day_index !== day.index;

  return (
    <section
      className={isTarget ? "day day-target" : "day"}
      onDragOver={drag ? (event) => { event.preventDefault(); drag.setOver(day.index); } : undefined}
      onDrop={drag ? (event) => { event.preventDefault(); drag.drop(day.index); } : undefined}
    >
      <header className="day-head">
        <div>
          <h2><i className="day-dot" style={{ background: dayColor(day.index) }} />{weekdayName(day.date)}</h2>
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
        <p className="day-free">{onMove ? "Nothing planned. Keep it open, or move an idea here." : "Nothing planned. A free day."}</p>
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
                <div
                  className={onMove ? "stop stop-movable" : "stop"}
                  draggable={Boolean(onMove)}
                  onDragStart={onMove ? (event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.id); drag.start(card); } : undefined}
                  onDragEnd={onMove ? drag.end : undefined}
                >
                  <time>{formatTime(card.start_min)}</time>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {card.image_url ? <img className="stop-photo" src={card.image_url} alt="" loading="lazy" draggable={false} /> : <span className="stop-photo" />}
                  <div className="stop-text">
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

export default function PlanDays({ days, members, bank = [], onMove }) {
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
        {days.map((day) => <Day key={day.index} day={day} days={days} members={members} onMove={onMove} drag={drag} />)}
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
