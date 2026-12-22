"use client";

// The Ideas column beside the calendar: every idea that is not in the plan.
//   - Search, filter by type and sort the list to find what to add.
//   - Drag an idea onto the calendar to add it at that time.
//   - Drag it onto the map (or press its pin button) to see where it is next
//     to the planned stops, then pick a day there.
//   - Dragging a calendar block back here takes it out of the plan.
//   - Tap an idea to open its details. "Add a stay, flight or booking" (the organizer's) sits
//     above the list, for things nobody votes on: an event, a stay, a flight.

import { Draggable } from "@fullcalendar/interaction";
import { useEffect, useRef, useState } from "react";
import { CATEGORY_LABELS, formatSpan } from "@/lib/cards";
import { HeartIcon, PlusIcon } from "./Icons";
import { MoveMenu, whyLeftOut } from "./PlanDays";
import { firstLetter } from "./People";

// The small pin on the "see it on the map" button.
export function PinIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

const SORTS = {
  likes: (a, b) => b.likes.length - a.likes.length || a.name.localeCompare(b.name),
  short: (a, b) => a.duration_min - b.duration_min || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
};

export default function PlanIdeas({ bank, days, onMove, onTry, tryingId, suggesting, onAdd, onOpen, onDrag }) {
  const list = useRef(null);
  const held = useRef(null); // the idea being dragged right now
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("likes");

  const categories = [...new Set(bank.map((card) => card.category))];
  const words = search.trim().toLowerCase();
  const ideas = bank
    .filter((card) => category === "all" || card.category === category)
    .filter((card) => !words || `${card.name} ${card.area || ""}`.toLowerCase().includes(words))
    .sort(SORTS[sort]);

  // Lets the calendar accept rows dragged out of this list.
  // This is set up once and kept: the page loads the trip again every few
  // seconds, and setting it up again in the middle of a drag would lose the drag.
  const canDrag = Boolean(onMove);
  useEffect(() => {
    if (!canDrag || !list.current) return;
    const draggable = new Draggable(list.current, {
      itemSelector: ".idea-row",
      eventData: (row) => ({ title: row.dataset.name, duration: { minutes: Number(row.dataset.minutes) }, create: false, backgroundColor: "#FFFFFF", borderColor: "#0F3D2A", textColor: "#1A1A1A" }),
    });
    return () => draggable.destroy();
  }, [canDrag]);

  // A row let go over the map is shown there instead of being added.
  useEffect(() => {
    if (!onTry) return;
    const moved = () => { if (held.current) onDrag?.(true); };
    const letGo = (event) => {
      const id = held.current;
      held.current = null;
      if (!id) return;
      onDrag?.(false);
      const point = event.changedTouches ? event.changedTouches[0] : event;
      const overMap = document.elementsFromPoint(point.clientX, point.clientY).some((element) => element.closest?.(".board-map"));
      if (overMap) onTry(id);
    };
    document.addEventListener("mousemove", moved);
    document.addEventListener("mouseup", letGo);
    document.addEventListener("touchend", letGo);
    return () => { document.removeEventListener("mousemove", moved); document.removeEventListener("mouseup", letGo); document.removeEventListener("touchend", letGo); };
  }, [onTry, onDrag]);

  const hold = (event) => { held.current = event.target.closest("button, select") ? null : event.currentTarget.dataset.id; };

  return (
    <section className="ideas-col" aria-label="Ideas not in the plan">
      {onAdd && <button type="button" className="btn-quiet event-add" onClick={() => onAdd()}><PlusIcon size={18} /> Add a stay, flight or booking</button>}
      <h2>Not in the plan</h2>
      <p className="ideas-hint">
        {bank.length === 0
          ? `Every idea is on the calendar. Drag a block here to ${suggesting ? "suggest taking" : "take"} it out.`
          : suggesting
            ? "Drag an idea onto the calendar to suggest a time, or onto the map to pick a day. The organizer decides."
            : "Drag an idea onto the calendar to add it at that time, or onto the map to pick a day."}
      </p>

      {bank.length > 3 && (
        <div className="ideas-find">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ideas" aria-label="Search ideas not in the plan" />
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort ideas">
            <option value="likes">Most liked</option>
            <option value="short">Shortest visit</option>
            <option value="name">A to Z</option>
          </select>
          {categories.length > 1 && (
            <div className="ideas-types" role="group" aria-label="Filter by type">
              <button className={category === "all" ? "chip on" : "chip"} onClick={() => setCategory("all")}>All</button>
              {categories.map((key) => (
                <button key={key} className={category === key ? "chip on" : "chip"} onClick={() => setCategory(key)}>{CATEGORY_LABELS[key] || key}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {bank.length > 0 && ideas.length === 0 && <p className="ideas-hint">Nothing matches. Clear the search or pick All.</p>}
      <ul ref={list}>
        {ideas.map((card) => (
          <li key={card.id} className={["idea-row", onMove && "idea-movable", tryingId === card.id && "on"].filter(Boolean).join(" ")}
            data-id={card.id} data-name={card.name} data-minutes={card.duration_min} onMouseDown={hold} onTouchStart={hold}>
            {card.image_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={card.image_url} alt="" className="idea-photo" draggable={false} />
              : <span className="idea-photo idea-letter">{firstLetter(card.name)}</span>}
            <div className="stop-text event-open" role="button" tabIndex={0} aria-label={`${card.name}. Open details.`}
              onClick={() => onOpen?.(card)} onKeyDown={(event) => { if (event.key === "Enter") onOpen?.(card); }}>
              <strong>{card.name}</strong>
              <span className="idea-meta">
                {[card.area, formatSpan(card.duration_min)].filter(Boolean).join(", ")}
                <span className="stop-likes"><HeartIcon size={12} />{card.likes.length}</span>
              </span>
              {/* An idea people liked that the planner still left out: say why. */}
              {card.likes.length > 0 && whyLeftOut(card) && <span className="event-why">{whyLeftOut(card)}</span>}
            </div>
            {onTry && card.lat != null && (
              <button className="idea-pin" onClick={() => onTry(card.id)} aria-label={`See ${card.name} on the map`} title="See on the map"><PinIcon /></button>
            )}
            {onMove && <MoveMenu card={card} days={days} onMove={onMove} suggesting={suggesting} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
