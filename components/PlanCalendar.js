"use client";

// The plan as a calendar, like Google Calendar: one column per trip day,
// hours down the side, each stop a block as tall as its visit is long.
// The gap between two blocks is the travel and the spare time between them.
// The whole day fits the height of the screen, so the calendar never scrolls.
//
// Dragging a block to another time or day asks the planner to move the stop
// there (onMoveTo). If the planner says no, the block goes back.
// The grid and the dragging come from the FullCalendar library.

import FullCalendar from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useMemo } from "react";
import { formatTime } from "@/lib/cards";
import { dayColor, dayTint } from "@/lib/itinerary";

// "2027-06-10T13:30:00" for a day and a number of minutes after midnight.
function at(date, minutes) {
  const day = new Date(date.getTime() + Math.floor(minutes / 1440) * 86400000);
  const rest = minutes % 1440;
  const two = (n) => String(n).padStart(2, "0");
  return `${day.toISOString().slice(0, 10)}T${two(Math.floor(rest / 60))}:${two(rest % 60)}:00`;
}

export default function PlanCalendar({ days, activeId, onPickStop, onHover, onMoveTo, onMove }) {
  const cards = days.flatMap((day) => day.stops);
  const first = days[0].date;

  // The blocks. They are rebuilt only when the plan itself changes, so the
  // page's regular refresh does not interrupt a drag.
  const planKey = cards.map((card) => `${card.id}:${card.day_index}:${card.start_min}:${card.duration_min}:${card.travel_min}`).join("|");
  const events = useMemo(() => {
    const list = [];
    for (const day of days) {
      for (const card of day.stops) {
        list.push({
          id: card.id,
          title: card.name,
          start: at(day.date, card.start_min),
          end: at(day.date, card.start_min + card.duration_min),
          backgroundColor: dayTint(day.index),
          extendedProps: { dot: dayColor(day.index), span: `${formatTime(card.start_min)} to ${formatTime(card.start_min + card.duration_min)}` },
          // A visit under an hour only has room for its name; under an hour and a half, one line of it.
          classNames: ["cal-stop", card.duration_min < 60 && "cal-short", card.duration_min < 90 && "cal-mid", card.id === activeId && "on"].filter(Boolean),
        });
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, activeId]);

  // A block was dropped somewhere new.
  async function dropped(info) {
    const [dayIndex, minute] = place(info.event.start);
    const worked = await onMoveTo(info.event.id, dayIndex, minute);
    if (!worked) info.revert();
  }

  // Where on the trip a calendar date is: which day, and how many minutes in.
  // (The calendar keeps trip-local time in a date's UTC fields.)
  function place(date) {
    const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return [Math.round((midnight - first.getTime()) / 86400000), date.getUTCHours() * 60 + date.getUTCMinutes()];
  }

  // An idea was dragged in from the Ideas column.
  function arrived(info) {
    const [dayIndex, minute] = place(info.date);
    onMoveTo(info.draggedEl.dataset.id, dayIndex, minute);
  }

  // A block was let go over the Ideas column: take it out of the plan.
  function letGo(info) {
    const under = document.elementFromPoint(info.jsEvent.clientX, info.jsEvent.clientY);
    if (onMove && under?.closest(".board-days")) onMove(info.event.id, null);
  }

  const find = (info) => cards.find((card) => card.id === info.event.id);

  return (
    <FullCalendar
      plugins={[timeGridPlugin, interactionPlugin]}
      timeZone="UTC"
      initialView="trip"
      views={{ trip: { type: "timeGrid", duration: { days: days.length } } }}
      initialDate={first.toISOString().slice(0, 10)}
      headerToolbar={false}
      allDaySlot={false}
      nowIndicator={false}
      height="100%"
      expandRows
      slotMinTime="08:00:00"
      slotMaxTime="24:00:00"
      slotDuration="00:30:00"
      slotLabelInterval="01:00"
      snapDuration="00:15:00"
      slotLabelFormat={{ hour: "numeric", meridiem: "short" }}
      dayHeaderContent={(info) => {
        const index = Math.round((info.date.getTime() - first.getTime()) / 86400000);
        return (
          <span className="cal-day">
            <i style={{ background: dayColor(index) }} />
            {info.date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}
            <small>{info.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</small>
          </span>
        );
      }}
      eventContent={(info) => (
        <span className="cal-block">
          <i style={{ background: info.event.extendedProps.dot }} />
          <b>{info.event.title}</b>
          <time>{info.event.extendedProps.span}</time>
        </span>
      )}
      slotEventOverlap={false}
      events={events}
      editable={Boolean(onMoveTo)}
      eventDurationEditable={false}
      eventDrop={dropped}
      droppable={Boolean(onMoveTo)}
      drop={arrived}
      dragRevertDuration={0}
      eventDragStop={letGo}
      eventClick={(info) => { const card = find(info); if (card) onPickStop(card); }}
      eventMouseEnter={(info) => onHover(info.event.id)}
      eventMouseLeave={() => onHover(null)}
    />
  );
}
