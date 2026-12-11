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
// Used by the organizer's Plan view (with `onMove`) and the read-only share page.

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import PlanDays from "./PlanDays";
import PlanIdeas from "./PlanIdeas";
import PlanMap from "./PlanMap";

// The calendar is only loaded when someone ticks it.
const PlanCalendar = dynamic(() => import("./PlanCalendar"), { ssr: false, loading: () => <p className="cal-loading">Opening the calendar…</p> });

const SECONDS_PER_STOP = 2.8;
const PANES = [["ideas", "Ideas"], ["calendar", "Calendar"]];
// Below this width there is room for the map and one other view.
const ROOM_FOR_THREE = 1360;

// `suggesting` is on for members: their moves are sent to the organizer as suggestions.
export default function PlanBoard({ days, bank, onMove, onMoveTo, onResize, suggesting, head, fresh, children }) {
  const boardRef = useRef(null);
  const quietUntil = useRef(0);   // while we scroll the page ourselves, scrolling does not change the day
  const timer = useRef(null);     // the "play the day" timer
  const [focusDay, setFocusDay] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [playing, setPlaying] = useState(null);
  // The map is always showing. The list (Ideas) and the calendar can each be
  // switched on or off beside it, and at least one of them stays on.
  const [show, setShow] = useState({ ideas: true, calendar: false, map: true });

  function toggle(pane) {
    const other = pane === "ideas" ? "calendar" : "ideas";
    const next = { ...show, [pane]: !show[pane] };
    // A phone or small laptop has room for the map and one other view, so
    // there the two work as a switch. So does turning off the last one.
    const tight = window.innerWidth < ROOM_FOR_THREE;
    if (next[pane] && tight) next[other] = false;
    if (!next.ideas && !next.calendar) next[other] = true;
    setShow(next);
  }

  // A wide screen starts with all three views: list, map and calendar.
  // A laptop without room for three starts with the map and the calendar.
  // (A phone keeps the list under the map.)
  // If the window is made narrower while three are on, the list steps aside.
  useEffect(() => {
    const fit = () => {
      if (window.innerWidth < ROOM_FOR_THREE) setShow((now) => (now.ideas && now.calendar && now.map ? { ...now, ideas: false } : now));
    };
    const start = requestAnimationFrame(() => {
      if (window.innerWidth >= ROOM_FOR_THREE) setShow({ ideas: true, calendar: true, map: true });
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
  const tryCard = (bank || []).find((card) => card.id === trying && card.lat != null) || null;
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

  const board = { focusDay, activeId, playing, pickStop, setHoverId, play, stopPlaying, changed: changed.ids, tryOnMap: onMove ? tryOnMap : null };

  // Which views are on, as a class: "views-im" is the usual list beside the
  // map, "views-imc" adds the calendar, "views-mc" is map and calendar, and so on.
  // The order on screen is always list, map, calendar: the map sits in the middle.
  const views = `views-${show.ideas ? "i" : ""}${show.map ? "m" : ""}${show.calendar ? "c" : ""}`;
  const classes = ["board", fresh && "board-fresh", views].filter(Boolean).join(" ");

  return (
    <div className={classes} ref={boardRef}>
      <div className="board-head">
        {head}
        <fieldset className="panes">
          <legend>Show</legend>
          {PANES.map(([pane, label]) => (
            <label key={pane}>
              <input type="checkbox" checked={show[pane]} onChange={() => toggle(pane)} />
              {label}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="board-map" onDragOver={onMove ? (event) => event.preventDefault() : undefined} onDrop={onMove ? droppedOnMap : undefined}>
        <PlanMap trying={tryCard} onTryDay={addTried} onStopTrying={() => setTrying(null)} suggesting={suggesting} days={days} focusDay={focusDay} activeId={activeId} hoverId={hoverId} changed={changed.ids} onPickDay={pickDay} onPickStop={pickStop} />
      </div>
      {show.calendar && (
        <div className="board-cal">
          <PlanCalendar days={days} activeId={activeId} changed={changed.ids} focusDay={focusDay} onShowDay={setFocusDay} playing={playing} onPlay={play} onStopPlaying={stopPlaying} onPickStop={(card) => pickStop(card, "calendar")} onHover={setHoverId} onMoveTo={onMoveTo} onMove={onMove} onResize={onResize} />
        </div>
      )}
      <div className="board-days">
        {/* Beside the calendar, the organizer's list shows the ideas still waiting; otherwise, the timed days. */}
        {show.calendar && onMove
          ? <PlanIdeas bank={bank} days={days} onMove={onMove} onTry={tryOnMap} tryingId={tryCard?.id} suggesting={suggesting} />
          : <PlanDays days={days} bank={bank} onMove={onMove} suggesting={suggesting} board={board} />}
        {children}
      </div>
    </div>
  );
}
