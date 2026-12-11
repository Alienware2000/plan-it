"use client";

// The plan as a calendar, like Google Calendar: one column per trip day,
// hours down the side, each stop a block as tall as its visit is long.
// The shaded strip above a block is the travel to get there.
//
// Dragging a block to another time or day asks the planner to move the stop
// there (onMoveTo). If the planner says no, the block goes back.
// The grid and the dragging come from the FullCalendar library.

import FullCalendar from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useMemo } from "react";
import { dayColor, dayTint } from "@/lib/itinerary";

// "2027-06-10T13:30:00" for a day and a number of minutes after midnight.
function at(date, minutes) {
  const day = new Date(date.getTime() + Math.floor(minutes / 1440) * 86400000);
  const rest = minutes % 1440;
  const two = (n) => String(n).padStart(2, "0");
  return `${day.toISOString().slice(0, 10)}T${two(Math.floor(rest / 60))}:${two(rest % 60)}:00`;
}

export default function PlanCalendar({ days, activeId, onPickStop, onHover, onMoveTo }) {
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
          borderColor: dayColor(day.index),
          textColor: "#1C1917",
          classNames: card.id === activeId ? ["cal-stop", "on"] : ["cal-stop"],
        });
        if (card.travel_min > 0) {
          list.push({
            id: `travel-${card.id}`,
            start: at(day.date, card.start_min - card.travel_min),
            end: at(day.date, card.start_min),
            display: "background",
            classNames: ["cal-travel"],
          });
        }
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, activeId]);

  // A block was dropped somewhere new.
  async function dropped(info) {
    const start = info.event.start; // the calendar keeps trip-local time in the UTC fields
    const midnight = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
    const dayIndex = Math.round((midnight - first.getTime()) / 86400000);
    const minute = start.getUTCHours() * 60 + start.getUTCMinutes();
    const worked = await onMoveTo(info.event.id, dayIndex, minute);
    if (!worked) info.revert();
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
      slotMinTime="07:00:00"
      slotMaxTime="24:00:00"
      scrollTime="08:30:00"
      slotDuration="00:30:00"
      snapDuration="00:15:00"
      slotLabelFormat={{ hour: "numeric", meridiem: "short" }}
      dayHeaderFormat={{ weekday: "short", day: "numeric" }}
      eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }}
      slotEventOverlap={false}
      events={events}
      editable={Boolean(onMoveTo)}
      eventDurationEditable={false}
      eventDrop={dropped}
      eventClick={(info) => { const card = find(info); if (card) onPickStop(card); }}
      eventMouseEnter={(info) => onHover(info.event.id)}
      eventMouseLeave={() => onHover(null)}
    />
  );
}
