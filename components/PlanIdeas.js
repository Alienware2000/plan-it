"use client";

// The Ideas column beside the calendar: every idea that is not in the plan,
// most liked first. Drag one onto the calendar to add it at that time, or use
// its Move menu. Dragging a calendar block back here takes it out of the plan.
// (Beside the calendar the timed list would say the same thing twice, so this
// column shows what is still waiting instead.)

import { Draggable } from "@fullcalendar/interaction";
import { useEffect, useRef } from "react";
import { formatSpan } from "@/lib/cards";
import { HeartIcon } from "./Icons";
import { MoveMenu } from "./PlanDays";

export default function PlanIdeas({ bank, days, onMove, suggesting }) {
  const list = useRef(null);
  const ideas = [...bank].sort((a, b) => b.likes.length - a.likes.length);

  // Lets the calendar accept rows dragged out of this list.
  useEffect(() => {
    if (!onMove || !list.current) return;
    const draggable = new Draggable(list.current, {
      itemSelector: ".idea-row",
      eventData: (row) => ({ title: row.dataset.name, duration: { minutes: Number(row.dataset.minutes) }, create: false }),
    });
    return () => draggable.destroy();
  }, [onMove]);

  return (
    <section className="ideas-col" aria-label="Ideas not in the plan">
      <h2>Not in the plan</h2>
      <p className="ideas-hint">
        {ideas.length === 0
          ? "Every idea is on the calendar. Drag a block here to take it out."
          : "Drag an idea onto the calendar to add it. Drag a block back here to take it out."}
      </p>
      <ul ref={list}>
        {ideas.map((card) => (
          <li key={card.id} className={onMove ? "idea-row idea-movable" : "idea-row"} data-id={card.id} data-name={card.name} data-minutes={card.duration_min}>
            {card.image_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={card.image_url} alt="" className="idea-photo" draggable={false} />
              : <span className="idea-photo idea-letter">{card.name.slice(0, 1)}</span>}
            <div className="stop-text">
              <strong>{card.name}</strong>
              <span>{[card.area, formatSpan(card.duration_min)].filter(Boolean).join(", ")}</span>
            </div>
            <span className="stop-likes"><HeartIcon size={14} />{card.likes.length}</span>
            {onMove && <MoveMenu card={card} days={days} onMove={onMove} suggesting={suggesting} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
