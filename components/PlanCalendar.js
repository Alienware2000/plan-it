"use client";

// The plan as a calendar, like Google Calendar: a column per day, hours
// down the side, each stop a block as tall as its visit is long.
// The switch at the top chooses one day or three days at a time, and the
// arrows step through the trip. Clicking a day's heading opens that day.
// The gap between two blocks is the travel and the spare time between them.
// The whole day fits the height of the screen, so the calendar never scrolls.
//
// Between two blocks a small label says how long the trip between them takes.
// Play visits every stop from the first day showing to the end of the trip,
// one by one, on the map; the calendar follows along.
// Dragging the bottom edge of a block makes the visit longer or shorter.
//
// Dragging a block to another time or day asks the planner to move the stop
// there (onMoveTo). If the planner says no, the block goes back.
// The grid and the dragging come from the FullCalendar library.

import FullCalendar from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "@/lib/cards";
import { dayColor, dayTint } from "@/lib/itinerary";
import { PlayIcon, StopIcon } from "./Icons";
import { hopText } from "./PlanDays";

// "2027-06-10T13:30:00" for a day and a number of minutes after midnight.
function at(date, minutes) {
  const day = new Date(date.getTime() + Math.floor(minutes / 1440) * 86400000);
  const rest = minutes % 1440;
  const two = (n) => String(n).padStart(2, "0");
  return `${day.toISOString().slice(0, 10)}T${two(Math.floor(rest / 60))}:${two(rest % 60)}:00`;
}

const monthDay = (date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekdayName = (date) => date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
const shortDay = (date) => date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

const Arrow = ({ back }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? "M14.5 6l-6 6 6 6" : "M9.5 6l6 6-6 6"} />
  </svg>
);

export default function PlanCalendar({ days, activeId, changed = {}, focusDay, onShowDay, playing, onPlay, onStopPlaying, onPickStop, onHover, onMoveTo, onMove, onResize }) {
  const cards = days.flatMap((day) => day.stops);
  const first = days[0].date;
  const calendar = useRef(null);

  // What is showing: `span` days (1 or 3) starting at trip day `from`.
  // A small screen starts on one day so the columns stay readable.
  const most = Math.min(3, days.length);
  const [span, setSpan] = useState(() => (window.innerWidth < 1180 ? 1 : most));
  const [from, setFrom] = useState(0);
  const last = days.length - span; // the latest day the range can start on
  const start = Math.min(Math.max(from, 0), last);

  function show(nextSpan, nextFrom) {
    const clamped = Math.min(Math.max(nextFrom, 0), days.length - nextSpan);
    setSpan(nextSpan);
    setFrom(clamped);
    // In day view the map shows that day too.
    if (onShowDay && nextSpan === 1) onShowDay(clamped);
  }

  // Keep the grid on the chosen range.
  useEffect(() => {
    const date = days[start].date.toISOString().slice(0, 10);
    queueMicrotask(() => calendar.current?.getApi().changeView(span === 1 ? "oneDay" : "someDays", date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [span, start]);

  // Opening straight into day view (a phone): the map shows that day too.
  useEffect(() => {
    if (span === 1 && onShowDay) onShowDay(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When a day or a stop is picked in the list or on the map, bring it into view.
  const wanted = activeId ? cards.find((card) => card.id === activeId)?.day_index : focusDay;
  const [seen, setSeen] = useState(wanted);
  if (wanted !== seen) {
    setSeen(wanted);
    if (wanted != null && (wanted < start || wanted >= start + span)) setFrom(Math.min(wanted, days.length - span));
  }

  const firstDay = days[start];
  const lastDay = days[start + span - 1];
  const stopCount = days.slice(start, start + span).reduce((sum, day) => sum + day.stops.length, 0);
  const title = span === 1 ? weekdayName(firstDay.date) : `${shortDay(firstDay.date)} to ${shortDay(lastDay.date)}`;
  const dates = span === 1 ? monthDay(firstDay.date) : `${monthDay(firstDay.date)} to ${monthDay(lastDay.date)}`;

  // The blocks. They are rebuilt only when the plan itself changes, so the
  // page's regular refresh does not interrupt a drag.
  const planKey = cards.map((card) => `${card.id}:${card.day_index}:${card.start_min}:${card.duration_min}:${card.travel_min}:${card.pinned_min}`).join("|");
  // `redraw` goes up after every drop, so the blocks are laid out again from
  // the saved plan and a dropped block never stays on top of another one.
  const [redraw, setRedraw] = useState(0);
  const events = useMemo(() => {
    const list = [];
    for (const day of days) {
      day.stops.forEach((card, index) => {
        // The trip from the stop before, shown as a label in the gap.
        const previous = day.stops[index - 1];
        if (previous && card.travel_min > 0) {
          list.push({
            id: `hop-${card.id}`,
            display: "background",
            start: at(day.date, previous.start_min + previous.duration_min),
            end: at(day.date, card.start_min),
            classNames: ["cal-hop"],
            extendedProps: { hop: hopText(previous, card) },
          });
        }
        list.push({
          id: card.id,
          title: card.name,
          start: at(day.date, card.start_min),
          end: at(day.date, card.start_min + card.duration_min),
          backgroundColor: dayTint(day.index),
          extendedProps: {
            dot: dayColor(day.index),
            span: `${formatTime(card.start_min)} to ${formatTime(card.start_min + card.duration_min)}`,
            area: card.area,
            photo: card.image_url,
            pinned: card.pinned_min != null && card.pinned_min === card.start_min,
          },
          // A visit under an hour only has room for its name; under an hour and a half, one line of it.
          classNames: ["cal-stop", card.duration_min < 60 && "cal-short", card.duration_min < 90 && "cal-mid", card.id === activeId && "on", changed[card.id] && `just-${changed[card.id]}`].filter(Boolean),
        });
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, activeId, redraw, Object.keys(changed).join()]);

  // A block was dropped somewhere new.
  async function dropped(info) {
    const [dayIndex, minute] = place(info.event.start);
    const worked = await onMoveTo(info.event.id, dayIndex, minute);
    if (!worked) info.revert();
    setRedraw((n) => n + 1);
  }

  // Where on the trip a calendar date is: which day, and how many minutes in.
  // (The calendar keeps trip-local time in a date's UTC fields.)
  function place(date) {
    const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return [Math.round((midnight - first.getTime()) / 86400000), date.getUTCHours() * 60 + date.getUTCMinutes()];
  }

  // The bottom edge of a block was dragged: the visit is longer or shorter.
  async function stretched(info) {
    const minutes = Math.round((info.event.end - info.event.start) / 60000);
    const worked = await onResize(info.event.id, minutes);
    if (!worked) info.revert();
    setRedraw((n) => n + 1);
  }

  // An idea was dragged in from the Ideas column.
  function arrived(info) {
    const [dayIndex, minute] = place(info.date);
    onMoveTo(info.draggedEl.dataset.id, dayIndex, minute).then(() => setRedraw((n) => n + 1));
  }

  // A block was let go over the Ideas column: take it out of the plan.
  function letGo(info) {
    const under = document.elementFromPoint(info.jsEvent.clientX, info.jsEvent.clientY);
    if (onMove && under?.closest(".board-days")) onMove(info.event.id, null);
  }

  // The hours down the side: an hour before the first stop to an hour after
  // the last, so the plan fills the screen and there is room to drag.
  const two = (n) => String(n).padStart(2, "0");
  const earliest = Math.min(9 * 60, ...cards.map((card) => card.start_min));
  const latest = Math.max(20 * 60, ...cards.map((card) => card.start_min + card.duration_min));
  const firstHour = Math.max(0, Math.floor(earliest / 60) - 1);
  const lastHour = Math.min(24, Math.ceil(latest / 60) + 1);
  const isPlaying = playing != null;

  const find = (info) => cards.find((card) => card.id === info.event.id);

  return (
    <div className={["cal", span === 1 && "cal-one", isPlaying && "cal-playing"].filter(Boolean).join(" ")}>
      <header className="cal-head">
        <div className="cal-title">
          <h2>{title}</h2>
          <p>{dates}, {stopCount} {stopCount === 1 ? "stop" : "stops"}</p>
        </div>
        {days.length > 1 && (
          <div className="cal-switch" role="group" aria-label="How many days to show">
            <button type="button" className={span === 1 ? "on" : ""} aria-pressed={span === 1} onClick={() => show(1, wanted ?? start)}>Day</button>
            <button type="button" className={span > 1 ? "on" : ""} aria-pressed={span > 1} onClick={() => show(most, start)}>{most} days</button>
          </div>
        )}
        {onPlay && cards.length > 1 && (
          <button
            type="button"
            className={isPlaying ? "cal-play on" : "cal-play"}
            aria-label={isPlaying ? "Stop playing" : "Play the trip on the map from this day"}
            onClick={() => (isPlaying ? onStopPlaying() : onPlay(days.slice(start)))}
          >
            {isPlaying ? <><StopIcon size={16} /> Stop</> : <><PlayIcon size={16} /> Play</>}
          </button>
        )}
        <div className="cal-step">
          <button type="button" aria-label="Earlier" disabled={start === 0} onClick={() => show(span, start - span)}><Arrow back /></button>
          <button type="button" aria-label="Later" disabled={start >= last} onClick={() => show(span, start + span)}><Arrow /></button>
        </div>
      </header>
      <div className="cal-grid">
    <FullCalendar
      ref={calendar}
      plugins={[timeGridPlugin, interactionPlugin]}
      timeZone="UTC"
      initialView="someDays"
      views={{
        oneDay: { type: "timeGrid", duration: { days: 1 } },
        someDays: { type: "timeGrid", duration: { days: most } },
      }}
      initialDate={first.toISOString().slice(0, 10)}
      headerToolbar={false}
      allDaySlot={false}
      nowIndicator={false}
      height="100%"
      expandRows
      slotMinTime={`${two(firstHour)}:00:00`}
      slotMaxTime={`${two(lastHour)}:00:00`}
      slotDuration="00:30:00"
      slotLabelInterval="01:00"
      snapDuration="00:15:00"
      slotLabelFormat={{ hour: "numeric", meridiem: "short" }}
      dayHeaderContent={(info) => {
        const index = Math.round((info.date.getTime() - first.getTime()) / 86400000);
        // The heading of a day. Clicking it opens that day on its own.
        return (
          <button type="button" className="cal-day" onClick={() => show(1, index)} aria-label={`Show only ${weekdayName(info.date)}`}>
            <span><i style={{ background: dayColor(index) }} />{shortDay(info.date)}</span>
            <b>{info.date.getUTCDate()}</b>
          </button>
        );
      }}
      eventContent={(info) => (info.event.display === "background" ? <span className="cal-hop-text">{info.event.extendedProps.hop}</span> : (
        <span className="cal-block">
          <i style={{ background: info.event.extendedProps.dot }} />
          <span className="cal-words">
            <b>{info.event.title}</b>
            <time>{info.event.extendedProps.span}{info.event.extendedProps.pinned && <em> · set by you</em>}</time>
            {info.event.extendedProps.area && <small>{info.event.extendedProps.area}</small>}
          </span>
          {info.event.extendedProps.photo
            // eslint-disable-next-line @next/next/no-img-element
            && <img src={info.event.extendedProps.photo} alt="" draggable={false} />}
        </span>
      ))}
      slotEventOverlap={false}
      events={events}
      editable={Boolean(onMoveTo)}
      eventDurationEditable={Boolean(onResize)}
      eventResize={stretched}
      eventDrop={dropped}
      droppable={Boolean(onMoveTo)}
      drop={arrived}
      dragRevertDuration={0}
      eventDragStop={letGo}
      eventClick={(info) => { const card = find(info); if (card) onPickStop(card); }}
      eventMouseEnter={(info) => onHover(info.event.id)}
      eventMouseLeave={() => onHover(null)}
    />
      </div>
    </div>
  );
}
