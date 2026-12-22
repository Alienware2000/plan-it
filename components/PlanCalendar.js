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
// Two stops at the same time lie one over the other. The one underneath
// keeps the whole width of the column with its name on its top line, and the
// one on top starts just below that line, so both names can be read.
//
// Dragging a block to another time or day asks the planner to move the stop
// there (onMoveTo). If the planner says no, the block goes back and the
// reason is shown. On a phone, press and hold a block for a moment, then drag;
// a quick swipe still scrolls the page. Tapping a block opens its details,
// which has a Move control too.
//
// What the blocks say about themselves:
//   a lock            a reservation or a locked flight: it will not drag
//   a dashed outline  a member's suggestion ("ghost"), where it would land
//   a red outline     a clash with a reservation or another stop
//   the bar on top    where the group is staying that night
// The travel label between two blocks is a button for the organizer: it
// opens the ways to get there (see LegChip).
// The grid and the dragging come from the FullCalendar library.

import FullCalendar from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "@/lib/cards";
import { countStops, dayColor, dayTint, lockedReason } from "@/lib/itinerary";
import { BedIcon, LockIcon, PlayIcon, PlusIcon, StopIcon } from "./Icons";
import LegChip from "./LegChip";
import { KindIcon } from "./StopDetails";

// FullCalendar compares every option with the one it had before. A new array,
// object or function counts as a change, and a change in the middle of a drag
// makes it lose track of the block: the drop was thrown away and the block
// jumped back. So everything it is given keeps the same identity from one
// render to the next: these, and `steady` and `live` further down.
const PLUGINS = [timeGridPlugin, interactionPlugin];
const HOUR_LABEL = { hour: "numeric", meridiem: "short" };
const bedAxis = () => <span className="event-staybar-axis"><BedIcon size={14} /></span>;

// A gap shorter than this has no room for a whole travel chip.
const TIGHT_GAP = 25;
// Half an hour on the calendar is at least this tall (.fc-timegrid-slot in
// app/globals.css), and the small chip of a short gap is this tall (plan.css).
const HALF_HOUR_PX = 26;
const TIGHT_CHIP_PX = 18;
// A block's name takes one line, about this many minutes tall. A stop that
// starts sooner than this after the one it lies over would cover its name.
const NAME_ROOM = 25;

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

// The date of a trip day as "2027-06-10", for a bar that runs across whole days.
const dateOnly = (date, addDays = 0) => new Date(date.getTime() + addDays * 86400000).toISOString().slice(0, 10);

// What goes inside each kind of block. Everything it draws comes with the
// block itself (`extendedProps`), so it does not change between renders.
// `act` holds the newest things to call when something is tapped.
function content(info, act) {
  const props = info.event.extendedProps;
  // The trip between two stops: a chip the organizer can tap to change the way.
  if (props.hop) {
    const { from, to } = props;
    const chip = <LegChip from={from} to={to} legs={props.legs} minutes={props.minutes} tight={props.tight} onPick={props.canPick ? (mode) => act.current.onSetLeg(from, to, mode) : undefined} />;
    if (!props.tight) return chip;
    // In a short gap the chip is pulled up over the foot of the stop before,
    // so that its own foot ends where the gap ends, just above the next stop.
    const gapPx = (props.gap * HALF_HOUR_PX) / 30;
    const lift = Math.round(gapPx - TIGHT_CHIP_PX - 1);
    // `--leg-over` is how many pixels of the chip lie over the stop before.
    // With a mouse that part lets the pointer through, so the foot of the
    // block can still be dragged there to change its length (see plan.css).
    return <span className="leg-hop-lift" style={{ marginTop: lift, "--leg-over": `${Math.max(0, -lift)}px` }}>{chip}</span>;
  }
  // A member's suggestion: a dashed block that opens the suggestion when tapped.
  if (props.ghost) {
    const ghost = props.ghost;
    return (
      <button type="button" className={props.on ? "ghost-block on" : "ghost-block"} onClick={() => act.current.onOpenGhost?.(ghost)}
        aria-label={`${props.who} suggested: ${props.text}. Open it.`}>
        <b>{ghost.card.name}</b>
        <span>{ghost.remove ? `${props.who}: take it out?` : `${props.who}: ${formatTime(ghost.startMin)}?`}</span>
      </button>
    );
  }
  if (props.stay) {
    return <span className="event-staybar-text"><BedIcon size={14} /> <b>{info.event.title}</b></span>;
  }
  const card = props.card;
  return (
    <span className="cal-block">
      <i style={{ background: props.dot }} />
      <span className="cal-words">
        <b>{props.locked && <LockIcon size={12} />}{card && <span className="event-kind"><KindIcon card={card} size={13} /></span>}{info.event.title}</b>
        <time>{props.span}{props.pinned && <em> · set by you</em>}{props.locked && <em> · {card?.kind === "flight" ? "locked" : "reserved"}</em>}</time>
        {props.area && <small>{props.area}</small>}
      </span>
      {props.photo
        // eslint-disable-next-line @next/next/no-img-element
        && <img src={props.photo} alt="" draggable={false} />}
    </span>
  );
}

export default function PlanCalendar({
  days, legs = null, activeId, changed = {}, focusDay, onShowDay, playing, onPlay, onStopPlaying, onOpen, onOpenGhost, onHover,
  onMoveTo, onMove, onResize, onSetLeg, onAdd, onRefuse, onTry, onDrag, ghosts = [], ghostId = null, conflicts = [], jump = null, me = "",
}) {
  const cards = days.flatMap((day) => day.stops);
  // Each stay over nights once, however many days it covers.
  const stays = [...new Map(days.flatMap((day) => day.stays || []).map((stay) => [stay.id, stay])).values()];
  const clashing = new Set(conflicts.flatMap((conflict) => conflict.ids));
  const first = days[0].date;
  const calendar = useRef(null);

  // What is showing: `span` days (1 or 3) starting at trip day `from`.
  // It starts on three days, on phones too; the Day button shows one at a time.
  const most = Math.min(3, days.length);
  // `jump` ({ dayIndex, turn }) asks for one day to be shown, e.g. the day of
  // a suggestion. A phone then shows that day alone, where a block has room for its words.
  const jumpAlone = () => jump != null && jump.dayIndex != null && window.innerWidth < 700;
  const [span, setSpan] = useState(() => (jumpAlone() ? 1 : most));
  const [from, setFrom] = useState(() => (jumpAlone() ? jump.dayIndex : 0));
  const [seenJump, setSeenJump] = useState(jump?.turn);
  let jumpedAlone = false;
  if (jump && jump.turn !== seenJump) {
    setSeenJump(jump.turn);
    if (jumpAlone()) { setSpan(1); setFrom(jump.dayIndex); jumpedAlone = true; }
  }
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
    // (A jump on a phone has just picked its own day, above. Without this
    // check the line below sent the calendar to another day.)
    if (!jumpedAlone && wanted != null && (wanted < start || wanted >= start + span)) setFrom(Math.min(wanted, days.length - span));
  }

  const firstDay = days[start];
  // While a day is played on a laptop, the calendar scrolls along to the stop on the map.
  useEffect(() => {
    if (playing == null || !activeId || window.innerWidth < 1000) return;
    grid.current?.querySelector(".cal-stop.on")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [playing, activeId]);

  const lastDay = days[start + span - 1];
  const stopCount = days.slice(start, start + span).reduce((sum, day) => sum + countStops(day), 0);
  const title = span === 1 ? weekdayName(firstDay.date) : `${shortDay(firstDay.date)} to ${shortDay(lastDay.date)}`;
  // "May 14 to 16" inside one month, "May 30 to Jun 1" across two.
  const sameMonth = firstDay.date.getUTCMonth() === lastDay.date.getUTCMonth();
  const dates = span === 1 ? monthDay(firstDay.date) : `${monthDay(firstDay.date)} to ${sameMonth ? lastDay.date.getUTCDate() : monthDay(lastDay.date)}`;

  // The blocks. They are rebuilt only when the plan itself changes, so the
  // page's regular refresh does not interrupt a drag.
  const planKey = [
    cards.map((card) => `${card.id}:${card.day_index}:${card.start_min}:${card.duration_min}:${card.travel_min}:${card.pinned_min}:${card.reserved}:${card.name}:${card.kind}:${clashing.has(card.id)}`).join("|"),
    stays.map((stay) => `${stay.id}:${stay.day_index}:${stay.start_min}:${stay.duration_min}:${stay.name}`).join("|"),
    ghosts.map((ghost) => `${ghost.id}:${ghost.dayIndex}:${ghost.startMin}:${ghost.durationMin}`).join("|"),
    JSON.stringify(legs || {}), ghostId, me, Boolean(onSetLeg),
  ].join("#");
  // `redraw` goes up after every drop, so the blocks are laid out again from
  // the saved plan and a dropped block never stays on top of another one.
  const [redraw, setRedraw] = useState(0);
  const changedKey = Object.keys(changed).join(); // the stops that just changed, as one word
  const events = useMemo(() => {
    const list = [];
    for (const day of days) {
      day.stops.forEach((card, index) => {
        // The trip from the stop before, shown as a label in the gap.
        const previous = day.stops[index - 1];
        const gap = previous ? card.start_min - (previous.start_min + previous.duration_min) : 0;
        if (previous && card.travel_min > 0 && gap > 0) {
          // In a short gap the chip is only the minutes and a picture, and it
          // hangs from the stop before, so it never lies over the next stop's name.
          const tight = gap < TIGHT_GAP;
          list.push({
            id: `hop-${card.id}`,
            display: "background",
            start: at(day.date, previous.start_min + previous.duration_min),
            end: at(day.date, card.start_min),
            classNames: ["cal-hop", tight && "leg-hop-tight"].filter(Boolean),
            // (the minutes and the chosen way are here so the label is drawn again when they change)
            extendedProps: { hop: true, from: previous, to: card, legs, tight, gap, canPick: Boolean(onSetLeg), minutes: card.travel_min, way: legs?.[`${previous.id}>${card.id}`] || "" },
          });
        }
        const locked = Boolean(card.reserved);
        // Two stops at the same time: the one later in the day's list lies
        // over the other, set in a little from the left.
        const end = card.start_min + card.duration_min;
        const before = day.stops.slice(0, index).filter((other) => other.start_min + other.duration_min > card.start_min);
        const over = before.length > 0;
        // When it starts at the same time, or just after, it would cover the
        // other one's name. So it is drawn a line lower: the whole line when
        // the two start within ten minutes of each other, half of it otherwise.
        // (`lock-drop-2`: a third stop at that time goes one more line down.)
        const close = before.filter((other) => card.start_min - other.start_min < NAME_ROOM);
        const sameStart = close.filter((other) => card.start_min - other.start_min < 10);
        let drop = "";
        if (sameStart.length > 1) drop = "lock-drop lock-drop-2";
        else if (sameStart.length === 1) drop = "lock-drop";
        else if (close.length > 0) drop = "lock-drop lock-drop-half";
        const after = day.stops.slice(index + 1).filter((other) => other.start_min < end);
        const under = after.length > 0;
        // (when the stop over it starts soon after, this one shows its name alone, on its top line)
        const underNear = after.some((other) => other.start_min - card.start_min < 45);
        // The stop after this one is so close that its travel chip lies over
        // this block's foot (see `tight` above): the grip mark moves aside for it.
        const next = day.stops[index + 1];
        const gapAfter = next ? next.start_min - end : 0;
        const chipOnFoot = Boolean(next) && next.travel_min > 0 && gapAfter > 0 && gapAfter < TIGHT_GAP;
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
            pinned: !locked && card.pinned_min != null && card.pinned_min === card.start_min,
            locked,
            card,
          },
          // A locked block cannot be made longer or shorter. Dragging it is
          // still noticed, so it can snap back and say why (see `dropped`).
          // (The key is left out for the others: FullCalendar reads a key that
          // is there but empty as "no", and then nothing could be resized.)
          ...(locked ? { durationEditable: false } : {}),
          // A visit under an hour only has room for its name; under an hour and a half, one line of it.
          classNames: ["cal-stop", card.duration_min < 60 && "cal-short", card.duration_min < 90 && "cal-mid", locked && "lock-block", clashing.has(card.id) && "lock-clash", over && "lock-over", drop, under && "lock-under", underNear && "lock-under-near", chipOnFoot && "leg-on-foot", card.id === activeId && "on", changed[card.id] && `just-${changed[card.id]}`].filter(Boolean),
        });
      });
    }
    // A suggestion from a member: a dashed block where the stop would land.
    // It is drawn over the column (like the travel labels), a little to the
    // right, so the stops already there stay readable and tappable.
    for (const ghost of ghosts) {
      const day = days[ghost.dayIndex];
      if (!day) continue;
      list.push({
        id: `ghost-${ghost.id}`,
        display: "background",
        start: at(day.date, ghost.startMin),
        // (at least an hour tall, so its two lines fit on a phone too)
        end: at(day.date, ghost.startMin + Math.max(ghost.durationMin, 60)),
        classNames: ["ghost-slot", ghost.id === ghostId && "ghost-slot-on"].filter(Boolean),
        extendedProps: { ghost, on: ghost.id === ghostId, text: ghost.suggestion.text, who: ghost.suggestion.member === me ? "You" : ghost.suggestion.member },
      });
    }
    // Where the group sleeps: a bar across the top of the days it covers.
    for (const stay of stays) {
      const nights = Math.floor((stay.start_min + stay.duration_min) / 1440);
      list.push({
        id: `stay-${stay.id}`,
        title: stay.name,
        allDay: true,
        start: dateOnly(days[stay.day_index]?.date || first),
        end: dateOnly(days[stay.day_index]?.date || first, nights + 1),
        editable: false,
        extendedProps: { stay: stay.id },
        classNames: ["event-staybar", stay.id === activeId && "on"].filter(Boolean),
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, activeId, redraw, changedKey]);

  // On a phone, holding a block "selects" it, and the library would then let
  // the next quick swipe on it drag it straight away. That fights scrolling the
  // page, so the selection is dropped when the finger lifts: every drag starts
  // with its own press and hold.
  const grid = useRef(null);
  useEffect(() => {
    const element = grid.current;
    if (!element) return;
    const letGoOfBlock = () => setTimeout(() => calendar.current?.getApi().dispatch({ type: "UNSELECT_EVENT" }), 60);
    element.addEventListener("touchend", letGoOfBlock, { passive: true });
    element.addEventListener("touchcancel", letGoOfBlock, { passive: true });
    return () => { element.removeEventListener("touchend", letGoOfBlock); element.removeEventListener("touchcancel", letGoOfBlock); };
  }, []);

  // The library measures its columns when it draws. If something changed while
  // another tab was open, it measured a hidden calendar, found no room, and
  // squashed every day into one. So it measures again whenever its space
  // changes, which includes coming back into view.
  useEffect(() => {
    const element = grid.current;
    if (!element) return;
    let before = 0;
    const watcher = new ResizeObserver(([entry]) => {
      const now = Math.round(entry.contentRect.width);
      if (now === 0 || now === before) { before = now; return; }
      before = now;
      requestAnimationFrame(() => calendar.current?.getApi().updateSize());
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  // A block was dropped somewhere new.
  async function dropped(info) {
    const card = find(info);
    // A reservation snaps back, and says why.
    if (card?.reserved) {
      info.revert();
      onRefuse?.(lockedReason(card));
      setRedraw((n) => n + 1);
      return;
    }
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
    const id = info.draggedEl?.dataset?.id;
    if (!id) return;
    const [dayIndex, minute] = place(info.date);
    onMoveTo(id, dayIndex, minute).then(() => setRedraw((n) => n + 1));
  }

  // A block was let go over the Ideas column: take it out of the plan.
  function letGo(info) {
    // A finger reports where it lifted in `changedTouches`; a mouse on the event itself.
    // (Without this a drag by touch failed here, and the block never moved on a phone.)
    const point = info.jsEvent.changedTouches?.[0] || info.jsEvent;
    if (!Number.isFinite(point?.clientX) || !Number.isFinite(point?.clientY)) return;
    const under = document.elementFromPoint(point.clientX, point.clientY);
    if (find(info)?.reserved) return;
    if (onMove && under?.closest(".board-days")) onMove(info.event.id, null);
    // Over the map: it asks which day to put it on.
    if (onTry && under?.closest(".board-map")) onTry(info.event.id);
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

  // A block, a ghost or the stay bar was tapped: open what it stands for.
  function clicked(info) {
    const props = info.event.extendedProps;
    if (props.stay) return onOpen(stays.find((stay) => stay.id === props.stay));
    const card = find(info);
    if (card) onOpen(card);
  }

  // What FullCalendar shows right now. While a block is being dragged or
  // stretched this is held as it was (`held`), so a refresh of the page that
  // lands in the middle cannot pull the block out from under the finger.
  const live = useMemo(() => ({
    events, allDaySlot: stays.length > 0, slotMinTime: `${two(firstHour)}:00:00`, slotMaxTime: `${two(lastHour)}:00:00`,
  }), [events, stays.length, firstHour, lastHour]);
  const [held, setHeld] = useState(null);
  const showing = held || live;

  // The newest version of everything the calendar calls back into. It is
  // read at the moment of the tap or the drop, never while drawing.
  const act = useRef({});
  useEffect(() => {
    act.current = { dropped, stretched, arrived, letGo, clicked, show, onHover, onSetLeg, onOpenGhost, onDrag, hold: () => setHeld(live), release: () => setHeld(null) };
  });
  const firstTime = first.getTime();
  // The options that are functions or objects, made once (see PLUGINS above).
  const steady = useMemo(() => ({
    views: {
      oneDay: { type: "timeGrid", duration: { days: 1 } },
      someDays: { type: "timeGrid", duration: { days: most } },
    },
    // The heading of a day. Clicking it opens that day on its own.
    dayHeaderContent: (info) => {
      const index = Math.round((info.date.getTime() - firstTime) / 86400000);
      return (
        <button type="button" className="cal-day" onClick={() => act.current.show(1, index)} aria-label={`Show only ${weekdayName(info.date)}`}>
          <span><i style={{ background: dayColor(index) }} />{shortDay(info.date)}</span>
          <b>{info.date.getUTCDate()}</b>
        </button>
      );
    },
    eventContent: (info) => content(info, act),
    eventDragStart: () => { act.current.hold(); act.current.onDrag?.(true); },
    eventResizeStart: () => act.current.hold(),
    eventResizeStop: () => act.current.release(),
    eventDragStop: (info) => { act.current.release(); act.current.onDrag?.(false); act.current.letGo(info); },
    eventDrop: (info) => act.current.dropped(info),
    eventResize: (info) => act.current.stretched(info),
    drop: (info) => act.current.arrived(info),
    eventClick: (info) => act.current.clicked(info),
    eventMouseEnter: (info) => act.current.onHover(info.event.extendedProps.stay || info.event.id),
    eventMouseLeave: () => act.current.onHover(null),
  }), [most, firstTime]);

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
            title={isPlaying ? "Stop" : "Watch the trip on the map, stop by stop"}
            onClick={() => (isPlaying ? onStopPlaying() : onPlay(days.slice(start)))}
          >
            {isPlaying ? <><StopIcon size={16} /> Stop</> : <><PlayIcon size={16} /> Play</>}
          </button>
        )}
        {onAdd && (
          <button type="button" className="event-plus" aria-label="Add a stay, flight or booking" title="Add a stay, flight or booking" onClick={() => onAdd(start)}><PlusIcon size={16} /> Add</button>
        )}
        {days.length > span && <div className="cal-step">
          <button type="button" aria-label="Earlier days" title="Earlier days" disabled={start === 0} onClick={() => show(span, start - span)}><Arrow back /></button>
          <button type="button" aria-label="Later days" title="Later days" disabled={start >= last} onClick={() => show(span, start + span)}><Arrow /></button>
        </div>}
      </header>
      <div className="cal-grid" ref={grid}>
    <FullCalendar
      ref={calendar}
      plugins={PLUGINS}
      timeZone="UTC"
      initialView="someDays"
      {...steady}
      initialDate={first.toISOString().slice(0, 10)}
      headerToolbar={false}
      allDaySlot={showing.allDaySlot}
      allDayContent={bedAxis}
      longPressDelay={300}
      eventLongPressDelay={300}
      nowIndicator={false}
      height="100%"
      expandRows
      slotMinTime={showing.slotMinTime}
      slotMaxTime={showing.slotMaxTime}
      slotDuration="00:30:00"
      slotLabelInterval="01:00"
      snapDuration="00:15:00"
      slotLabelFormat={HOUR_LABEL}
      slotEventOverlap={false}
      events={showing.events}
      editable={Boolean(onMoveTo)}
      eventDurationEditable={Boolean(onResize)}
      droppable={Boolean(onMoveTo)}
      dragRevertDuration={0}
    />
      </div>
    </div>
  );
}
