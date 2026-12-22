"use client";

// The plan as one view: the itinerary timeline and a live map side by side
// (the map sits on top on a phone). On a laptop, three checkboxes choose which
// of the list ("Ideas"), the calendar and the map are showing.
// This component owns what the views share:
//
//   focusDay  the day the map is showing. It follows the timeline as you
//             scroll, so reading the plan moves the map with you.
//   activeId  the selected stop. The map flies to it.
//   hoverId   the stop under the mouse. Its pin lights up.
//   playing   the day being "played": the map visits its stops one by one.
//
//   detailId  the stop whose details card is open (see StopDetails).
//   form      the add or edit form, when it is open (see EventForm).
//
// It also works out two things every view draws the same way:
//   conflicts  clashes with a reservation or between stops (findConflicts)
//   ghosts     members' suggestions, each with the day and time it would land,
//              drawn as dashed blocks on the calendar and dashed rows in the list
//
// Used by the organizer's Plan view (with `onMove` and `plan`) and the read-only share page.

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { findConflicts, moveCard } from "@/lib/itinerary";
import { SHOW_DAY_EVENT } from "@/lib/suggestions";
import EventForm from "./EventForm";
import PlanDays from "./PlanDays";
import PlanIdeas from "./PlanIdeas";
import PlanMap from "./PlanMap";
import { isPlanOnly } from "@/lib/cards";
import { PinIcon } from "./Icons";
import StopDetails from "./StopDetails";

// The calendar is only loaded when someone ticks it.
const PlanCalendar = dynamic(() => import("./PlanCalendar"), { ssr: false, loading: () => <p className="cal-loading">Opening the calendar…</p> });

const SECONDS_PER_STOP = 2.8;
const PANES = [["ideas", "Ideas"], ["calendar", "Calendar"]]; // on a small screen the first one is the plan as a list
// Below this width there is room for the map and one other view.
const ROOM_FOR_THREE = 1360;
// The views someone picked are remembered in this browser under this name.
const VIEWS_KEY = "plan-it:plan-views";

// `suggesting` is on for members: their moves are sent to the organizer as suggestions.
// `plan` holds what this person may do to a stop (see StopDetails); it is empty on the share page.
// `suggestions` are the open suggestions this person may see.
export default function PlanBoard({ trip, days, bank, me = "", canEdit = false, plan = {}, suggestions = [], onMove, onMoveTo, onResize, suggesting, head, fresh, children }) {
  const boardRef = useRef(null);
  const quietUntil = useRef(0);   // while we scroll the page ourselves, scrolling does not change the day
  const timer = useRef(null);     // the "play the day" timer
  const [focusDay, setFocusDay] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [detailId, setDetailId] = useState(null);   // the stop whose details card is open
  const [ghostId, setGhostId] = useState(null);     // the suggestion being pointed at
  const [form, setForm] = useState(null);           // the add or edit form: { card } or { start }
  const [jump, setJump] = useState(null);           // the day the calendar was last asked to show: { dayIndex, turn }
  // The map is always showing. The list (Ideas) and the calendar can each be
  // switched on or off beside it, and at least one of them stays on.
  const [show, setShow] = useState({ ideas: true, calendar: false, map: true });
  // A phone or small laptop has room for the map and one other view. There
  // the two are a switch (one or the other), and they are drawn as one.
  const [tight, setTight] = useState(false);

  function toggle(pane) {
    const other = pane === "ideas" ? "calendar" : "ideas";
    const next = { ...show, [pane]: !show[pane] };
    // With room for one, turning one on turns the other off. So does turning off the last one.
    if (next[pane] && window.innerWidth < ROOM_FOR_THREE) next[other] = false;
    if (!next.ideas && !next.calendar) next[other] = true;
    setShow(next);
    // Remember the choice for the next visit.
    try { localStorage.setItem(VIEWS_KEY, next.ideas && next.calendar ? "both" : next.calendar ? "calendar" : "ideas"); } catch { /* private browsing: nothing to remember */ }
  }

  // The views start as they were left last time. Without that, a wide screen
  // starts with all three views (list, map and calendar), a laptop without
  // room for three starts with the map and the calendar, and a phone keeps
  // the list under the map.
  // If the window is made narrower while three are on, the list steps aside,
  // and it comes back when there is room again.
  const steppedAside = useRef(false);
  useEffect(() => {
    const fit = () => {
      setTight(window.innerWidth < ROOM_FOR_THREE);
      const roomy = window.innerWidth >= ROOM_FOR_THREE;
      setShow((now) => {
        if (!roomy && now.ideas && now.calendar && now.map) { steppedAside.current = true; return { ...now, ideas: false }; }
        if (roomy && steppedAside.current) { steppedAside.current = false; return { ...now, ideas: true }; }
        return now;
      });
    };
    const start = requestAnimationFrame(() => {
      const roomy = window.innerWidth >= ROOM_FOR_THREE;
      setTight(!roomy);
      let saved = null;
      try { saved = localStorage.getItem(VIEWS_KEY); } catch { /* nothing remembered */ }
      if (saved === "ideas") setShow({ ideas: true, calendar: false, map: true });
      else if (saved === "calendar") setShow({ ideas: false, calendar: true, map: true });
      else if (roomy) setShow({ ideas: true, calendar: true, map: true });
      else if (window.innerWidth >= 1000) setShow({ ideas: false, calendar: true, map: true });
    });
    window.addEventListener("resize", fit);
    return () => { cancelAnimationFrame(start); window.removeEventListener("resize", fit); };
  }, []);

  // ----- show what just changed -----
  // Each time the plan arrives, compare it with the one before. A stop that
  // went to another day (or joined the plan) is "moved"; one whose time
  // shifted because of that is "timed". They are highlighted for a moment in
  // the list, on the calendar and on the map. Nothing waits for this.
  const places = {};
  for (const day of days) for (const card of day.stops) places[card.id] = `${day.index}:${card.start_min}:${card.duration_min}`;
  const placesKey = Object.entries(places).map(([id, place]) => `${id}:${place}`).join("|");
  const [seen, setSeen] = useState({ key: placesKey, places });
  const [changed, setChanged] = useState({ ids: {}, turn: 0 });
  if (seen.key !== placesKey) {
    const ids = {};
    for (const [id, place] of Object.entries(places)) {
      const before = seen.places[id];
      if (before === place) continue;
      ids[id] = !before || before.split(":")[0] !== place.split(":")[0] ? "moved" : "timed";
    }
    setSeen({ key: placesKey, places });
    // A whole new plan (first build, or a rebuild) is not highlighted stop by stop.
    const few = Object.keys(seen.places).length > 0 && Object.keys(ids).length <= 14;
    setChanged({ ids: few ? ids : {}, turn: changed.turn + 1 });
  }
  useEffect(() => {
    const clear = setTimeout(() => setChanged((now) => ({ ...now, ids: {} })), 1600);
    return () => clearTimeout(clear);
  }, [changed.turn]);

  // ----- trying an idea on the map -----
  // An idea that is not in the plan can be dropped on the map (or its pin
  // button pressed). The map then shows where it is next to the planned stops
  // and offers the days to add it to.
  const [trying, setTrying] = useState(null);
  // (A stop can be dragged here from the calendar too, to pick another day for it.)
  const tryCard = [...(bank || []), ...days.flatMap((day) => day.stops)].find((card) => card.id === trying) || null;
  const [dragging, setDragging] = useState(false); // something is being dragged: the map says it can be dropped there
  // Stops in the plan with no spot on the map. (A flight never has one.)
  const lost = plan.refresh ? days.flatMap((day) => [...day.stops, ...(day.stays || [])]).filter((card, i, all) => card.lat == null && card.kind !== "flight" && (canEdit || !isPlanOnly(card)) && all.findIndex((other) => other.id === card.id) === i) : [];
  function tryOnMap(cardId) {
    stopPlaying();
    setActiveId(null);
    setFocusDay(null);
    setTrying(cardId);
    boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });   // bring the whole map into view
  }
  function addTried(dayIndex) {
    if (!tryCard) return;
    onMove(tryCard.id, dayIndex);
    setTrying(null);
    setFocusDay(dayIndex);
  }
  // A row dragged from the timed list ("Still in the bank") and dropped on the map.
  function droppedOnMap(event) {
    const id = event.dataTransfer.getData("text/plain");
    if (!(bank || []).some((card) => card.id === id)) return;
    event.preventDefault();
    tryOnMap(id);
  }

  // ----- details, suggestions and clashes -----
  // Every card the plan knows: the stops, the stays over nights, and the ideas not in the plan.
  const stays = [...new Map(days.flatMap((day) => day.stays || []).map((stay) => [stay.id, stay])).values()];
  const allCards = [...days.flatMap((day) => day.stops), ...stays, ...(bank || [])];
  const conflicts = findConflicts(days);
  const detailCard = allCards.find((card) => card.id === detailId) || null;

  // Each suggestion as a "ghost": the stop, and the day and time it would land.
  // Older suggestions did not save a time, so it is worked out here the same way the planner would.
  const ghostKey = `${JSON.stringify(suggestions)}|${placesKey}`;
  const ghosts = useMemo(() => {
    const list = [];
    for (const suggestion of suggestions) {
      const card = allCards.find((c) => c.id === suggestion.cardId);
      if (!card) continue;
      if (suggestion.dayIndex == null) {
        // "Take it out": the ghost sits on the stop itself.
        if (card.status === "scheduled") list.push({ id: suggestion.id, suggestion, card, dayIndex: card.day_index, startMin: card.start_min, durationMin: card.duration_min, remove: true });
        continue;
      }
      let startMin = suggestion.startMin;
      if (startMin == null && trip) startMin = moveCard(trip, allCards, card.id, suggestion.dayIndex).start;
      if (startMin == null) startMin = card.start_min ?? 12 * 60;
      list.push({ id: suggestion.id, suggestion, card, dayIndex: suggestion.dayIndex, startMin, durationMin: card.duration_min, remove: false });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghostKey]);

  // Opens a stop's details card, and shows it on the map.
  function openStop(card) {
    stopPlaying();
    setTrying(null);
    setActiveId(card.id);
    if (card.status === "scheduled") setFocusDay(card.day_index);
    setGhostId(null);
    setDetailId(card.id);
  }
  // After a stop moves to another day, the map and the list go to that day too.
  const followed = !plan.place ? plan : {
    ...plan,
    place: async (cardId, spot) => {
      const problem = await plan.place(cardId, spot);
      if (!problem && spot.dayIndex != null) setFocusDay(spot.dayIndex);
      return problem;
    },
  };
  function openGhost(ghost) {
    if (!ghost) return;
    setGhostId(ghost.id);
    setDetailId(ghost.card.id);
  }
  // Opens the form for a new event. `dayIndex` is the day it starts on, when one was picked.
  function addEvent(dayIndex) {
    setDetailId(null);
    setForm({ start: { dayIndex: dayIndex ?? focusDay ?? 0, startMin: 12 * 60 } });
  }

  // The trip page asks for a day to be shown (the "next step" line about a
  // suggestion was tapped): switch to the calendar, go to that day and point
  // at the ghost block.
  useEffect(() => {
    const showDay = (event) => {
      const { dayIndex, suggestionId } = event.detail || {};
      const ghost = ghosts.find((g) => g.id === suggestionId);
      const day = dayIndex ?? ghost?.dayIndex ?? null;
      clearTimeout(timer.current);
      setPlaying(null);
      setActiveId(null);
      setGhostId(suggestionId || null);
      if (day != null) setFocusDay(day);
      setJump((before) => ({ dayIndex: day, turn: (before?.turn || 0) + 1 }));
      setShow((now) => (window.innerWidth < ROOM_FOR_THREE ? { ...now, ideas: false, calendar: true } : { ...now, calendar: true }));
      quietUntil.current = Date.now() + 1500;
      // Once the calendar has drawn, bring the ghost block (or the calendar) into
      // view: on a phone it sits under the map. The calendar loads on first use,
      // so look for it a few times.
      let tries = 0;
      const bring = () => {
        const board = boardRef.current;
        const target = board?.querySelector(".board-cal .ghost-block.on") || (tries >= 8 ? board?.querySelector(".board-cal .fc") : null);
        if (target) {
          // On a laptop the calendar scrolls inside its own panel.
          if (window.innerWidth >= 1000) return target.scrollIntoView({ behavior: "smooth", block: "nearest" });
          // On a phone the map and the calendar's heading stick to the top, so aim just below them.
          const head = board.querySelector(".cal-head");
          const covered = (parseFloat(getComputedStyle(head).top) || 0) + head.offsetHeight;
          return window.scrollTo({ top: window.scrollY + target.getBoundingClientRect().top - covered - 48, behavior: "smooth" });
        }
        tries += 1;
        if (tries <= 12) setTimeout(bring, 250);
      };
      setTimeout(bring, 250);
    };
    window.addEventListener(SHOW_DAY_EVENT, showDay);
    return () => window.removeEventListener(SHOW_DAY_EVENT, showDay);
  }, [ghosts]);

  const hush = (ms = 1100) => { quietUntil.current = Date.now() + ms; };
  const scrollTo = (element) => { hush(); element?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };

  function stopPlaying() {
    clearTimeout(timer.current);
    setPlaying(null);
  }

  // A stop was clicked, in the timeline ("list") or on the map ("map").
  function pickStop(card, from) {
    stopPlaying();
    setTrying(null);
    // A stay has no row of its own in the list, so its pin opens the details card.
    if (from === "map" && stays.some((stay) => stay.id === card.id)) return openStop(card);
    const again = activeId === card.id;
    setActiveId(again ? null : card.id);
    setFocusDay(card.day_index);
    if (from !== "list") scrollTo(document.getElementById(`stop-${card.id}`));
  }

  // A day button on the map was clicked. `null` means the whole trip.
  function pickDay(index) {
    stopPlaying();
    setTrying(null);
    setActiveId(null);
    setFocusDay(index);
    hush();
    if (index === null) boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    else boardRef.current?.querySelector(`[data-day="${index}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Visits each stop of a day in order, then pulls back to show the whole day.
  // Given a list of days (from the calendar), it plays them one after another.
  function play(dayOrDays) {
    stopPlaying();
    const stops = [].concat(dayOrDays).flatMap((day) => day.stops).filter((card) => card.lat != null && card.lng != null);
    if (stops.length === 0) return;
    let next = 0;
    const step = () => {
      if (next >= stops.length) { setActiveId(null); setPlaying(null); return; }
      setFocusDay(stops[next].day_index);
      setPlaying(stops[next].day_index);
      setActiveId(stops[next].id);
      hush(SECONDS_PER_STOP * 1000 + 400);
      document.getElementById(`stop-${stops[next].id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      next += 1;
      timer.current = setTimeout(step, SECONDS_PER_STOP * 1000);
    };
    step();
  }

  // Follow the timeline: the day whose section has reached the reading line
  // (a little below the sticky header or map) becomes the day in focus.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const board = boardRef.current;
      if (!board || Date.now() < quietUntil.current) return;
      // The map follows the timed list when the two are side by side.
      if (!show.ideas || !show.map || show.calendar) return;
      const map = board.querySelector(".board-map").getBoundingClientRect();
      const sideBySide = map.left > 200;
      const line = sideBySide ? map.top + 170 : map.bottom + 90;
      // On a phone, the page starts on the whole trip. Days take over once
      // the map has been scrolled up to where it sticks.
      const mapEl = board.querySelector(".board-map");
      const stuck = sideBySide || map.top <= parseFloat(getComputedStyle(mapEl).top) + 4;
      let current = null;
      for (const section of board.querySelectorAll("[data-day]")) {
        if (stuck && section.getBoundingClientRect().top <= line) current = Number(section.dataset.day);
      }
      setFocusDay((before) => {
        if (before !== current) setActiveId(null);
        return current;
      });
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    // Scrolling by hand takes over from "play the day".
    const onHand = () => { clearTimeout(timer.current); setPlaying(null); quietUntil.current = 0; };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onHand, { passive: true });
    window.addEventListener("touchmove", onHand, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer.current);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onHand);
      window.removeEventListener("touchmove", onHand);
    };
  }, [show.ideas, show.map, show.calendar]);

  const board = {
    focusDay, activeId, playing, pickStop, setHoverId, play, stopPlaying, changed: changed.ids, tryOnMap: onMove ? tryOnMap : null,
    me, open: openStop, openGhost, ghosts, ghostId, conflicts, legs: trip?.legs || null,
    setLeg: plan.setLeg || null,           // the organizer can change how a leg is travelled
    add: plan.create ? addEvent : null,    // and add an event, stay or flight
  };

  // Which views are on, as a class: "views-im" is the usual list beside the
  // map, "views-imc" adds the calendar, "views-mc" is map and calendar, and so on.
  // The order on screen is always list, map, calendar: the map sits in the middle.
  const views = `views-${show.ideas ? "i" : ""}${show.map ? "m" : ""}${show.calendar ? "c" : ""}`;
  const classes = ["board", fresh && "board-fresh", views].filter(Boolean).join(" ");

  return (
    <div className={classes} ref={boardRef}>
      <div className="board-head">
        {head}
        {/* A stop we could not find has no pin. Say so, and open its details to fix it. */}
        {lost.length > 0 && (
          <button type="button" className="ghost-line lost-line" onClick={() => { setGhostId(null); setDetailId(lost[0].id); }}>
            <PinIcon size={16} />
            <span>{lost.length === 1 ? `${lost[0].name} is` : `${lost.length} stops are`} not on the map yet.</span>
            <b>Add its address</b>
          </button>
        )}
        <fieldset className="panes">
          <legend>Show next to the map</legend>
          {/* With room for both they are two checkboxes; with room for one, a switch between the two. */}
          {PANES.map(([pane, label]) => (
            <label key={pane}>
              <input type={tight ? "radio" : "checkbox"} name={tight ? "plan-view" : undefined} checked={show[pane]} onChange={() => toggle(pane)} />
              {pane === "ideas" && (tight || !onMove) ? "Day by day" : label}
            </label>
          ))}
        </fieldset>
      </div>
      <div className={dragging ? "board-map board-map-drop" : "board-map"} onDragOver={onMove ? (event) => event.preventDefault() : undefined} onDrop={onMove ? droppedOnMap : undefined}>
        <PlanMap trying={tryCard} onTryDay={addTried} onStopTrying={() => setTrying(null)} suggesting={suggesting} days={days} focusDay={focusDay} activeId={activeId} hoverId={hoverId} changed={changed.ids} onPickDay={pickDay} onPickStop={pickStop} />
        {dragging && <p className="map-drop">Drop it here to pick a day</p>}
      </div>
      {show.calendar && (
        <div className="board-cal">
          <PlanCalendar days={days} legs={board.legs} activeId={activeId} changed={changed.ids} focusDay={focusDay} onShowDay={setFocusDay} playing={playing} onPlay={play} onStopPlaying={stopPlaying}
            onOpen={openStop} onOpenGhost={openGhost} onHover={setHoverId} onMoveTo={onMoveTo} onMove={onMove} onResize={onResize} onTry={onMove ? tryOnMap : undefined} onDrag={onMove ? setDragging : undefined}
            onSetLeg={board.setLeg} onAdd={board.add} onRefuse={plan.say && ((why) => plan.say(canEdit ? why : why.replace(/ Unlock it.*$/, " Its time is fixed.")))} ghosts={ghosts} ghostId={ghostId} conflicts={conflicts} jump={jump} me={me} />
        </div>
      )}
      <div className="board-days">
        {/* Beside the calendar, the organizer's list shows the ideas still waiting; otherwise, the timed days. */}
        {show.calendar && onMove
          ? <PlanIdeas bank={bank} days={days} onMove={onMove} onTry={tryOnMap} tryingId={tryCard?.id} suggesting={suggesting} onAdd={board.add} onOpen={openStop} onDrag={setDragging} />
          : <PlanDays days={days} bank={bank} onMove={onMove} suggesting={suggesting} board={board} />}
        {children}
      </div>

      {/* The details card of the stop that was tapped. */}
      {detailCard && !form && (
        <StopDetails
          key={detailCard.id}
          card={detailCard} trip={trip} days={days} me={me} canEdit={canEdit} conflicts={conflicts} plan={followed}
          suggestions={suggestions.filter((s) => s.cardId === detailCard.id)}
          onEdit={plan.edit ? () => setForm({ card: detailCard }) : undefined}
          onClose={() => { setDetailId(null); setGhostId(null); }}
        />
      )}
      {/* Adding an event, stay or flight, or editing a stop. */}
      {form && (
        <EventForm
          trip={trip} days={days} card={form.card || null} start={form.start} stays={allCards.filter((card) => card.kind === "stay")}
          onClose={() => setForm(null)}
          onSave={async (body) => {
            const problem = await (form.card ? plan.edit(body) : plan.create(body));
            if (!problem) setForm(null);
            return problem;
          }}
        />
      )}
    </div>
  );
}
