"use client";

// The live map beside the itinerary. It does not keep its own state: the
// PlanBoard tells it which day is in focus and which stop is selected, and
// the map moves its camera to match.
//
//   - Every stop is a round pin showing the place's photo, joined by a route line.
//   - The day in focus is drawn strong and named; other days fade back.
//   - A selected stop gets a close, tilted view with 3D buildings.
//   - A flight or train has a pin at both ends and a line between them. The camera
//     fits the end near the trip, so an ocean crossing does not shrink the city.
//   - Custom events, flights and stays with a known place are pins too. A stay
//     (where the group sleeps) shows a bed and stays on the map for every day it covers.
//
// Drawn with the MapLibre library. All map labels are in English.

import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { formatSpan, formatTime } from "@/lib/cards";
import { dayColor, distanceKm } from "@/lib/itinerary";
import { arriveAt, leaveFrom, legBetween, legText } from "@/lib/travel";
import { MAP_STYLE, arc, prepareMap } from "@/lib/mapstyle";

const weekday = (day, length = "long") => day.date.toLocaleDateString("en-US", { weekday: length, timeZone: "UTC" });
const located = (card) => card.lat != null && card.lng != null;

// A small drawing for a pin with no photo: a bed for a stay, a plane for a flight.
const GLYPHS = {
  stay: '<path d="M3.5 18.5v-12M3.5 15h17v3.5M20.5 15v-2.5a3 3 0 0 0-3-3H10V15" /><circle cx="6.8" cy="11.5" r="1.6" />',
  flight: '<path d="M10.5 13.5L3.5 11l1.5-1.5 7 .5 4.5-4.5c1-1 2.8-1.3 3.5-.5s.5 2.5-.5 3.5L15 13l.5 7-1.5 1.5-2.5-7-3 3v2.5L7 21.5 6 18l-3.5-1 1.5-1.5H6.5z" />',
};
function glyph(kind) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[kind]}</svg>`;
}

export default function PlanMap({ days, focusDay, activeId, hoverId, changed = {}, trying = null, onTryDay, onStopTrying, suggesting, onPickDay, onPickStop }) {
  // "Fri", or "Fri 28" on a trip long enough to have two Fridays.
  const dayLabel = (day) => (days.length > 7 ? `${weekday(day, "short")} ${day.date.getUTCDate()}` : weekday(day, "short"));
  const box = useRef(null);       // the <div> the map draws into
  const mapRef = useRef(null);    // the MapLibre map
  const libRef = useRef(null);    // the MapLibre library, once loaded
  const pins = useRef({});        // card id -> { marker, day, card }
  const pickStop = useRef(onPickStop);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState("");     // the map's width and height, so the camera refits when its panel changes

  useEffect(() => { pickStop.current = onPickStop; });

  // Changes whenever the stops or their order change, so we know when to redraw.
  // Each stay over nights once, however many days it covers.
  const stays = [...new Map(days.flatMap((day) => day.stays || []).map((stay) => [stay.id, stay])).values()].filter(located);
  const signature = [
    days.map((day) => day.stops.map((card) => `${card.id}@${card.lat},${card.lng}@${card.flight?.from?.lat},${card.flight?.to?.lat}`).join(",")).join("|"),
    stays.map((stay) => `${stay.id}@${stay.lat},${stay.lng}:${stay.day_index}:${stay.duration_min}`).join(","),
  ].join("#");
  const changedKey = Object.keys(changed).join(); // the stops that just changed, as one word

  // ----- start the map once -----
  useEffect(() => {
    let cancelled = false;
    // The map library needs the browser, so it is loaded here and not at the top of the file.
    import("maplibre-gl").then((module) => {
      if (cancelled) return;
      const maplibre = module.default;
      libRef.current = maplibre;
      const first = days.flatMap((day) => day.stops).find(located);
      const map = new maplibre.Map({
        container: box.current,
        style: MAP_STYLE,
        center: first ? [first.lng, first.lat] : [0, 20],
        zoom: first ? 10.5 : 1.5,
        attributionControl: { compact: true },
      });
      map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), "bottom-right");
      map.on("load", () => {
        prepareMap(map);
        // The route lines: a white edge underneath, the day's colour on top.
        map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "routes-edge", type: "line", source: "routes",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.5 },
        });
        map.addLayer({
          id: "routes-line", type: "line", source: "routes",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#2C3C68", "line-width": 3.5, "line-opacity": 0.6 },
        });
        // The map credit starts opened out, which covers a lot of a phone. Fold it to its "i" button.
        const credit = box.current?.querySelector(".maplibregl-ctrl-attrib");
        credit?.classList.remove("maplibregl-compact-show");
        credit?.removeAttribute("open");
        mapRef.current = map;
        setReady(true);
      });
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- draw the pins and route lines when the plan changes -----
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const maplibre = libRef.current;

    Object.values(pins.current).forEach((pin) => pin.marker.remove());
    pins.current = {};
    const routes = [];
    for (const day of days) {
      const stops = day.stops.filter(located);
      stops.forEach((card, i) => {
        const pin = document.createElement("button");
        pin.className = "pin";
        pin.setAttribute("aria-label", `${card.name}, ${weekday(day)} ${formatTime(card.start_min)}`);
        // The pin is the place's photo. Without one, it shows the stop's number.
        const number = document.createElement("b");
        if (card.image_url) {
          const photo = document.createElement("img");
          photo.src = card.image_url;
          photo.alt = "";
          number.append(photo);
        } else if (GLYPHS[card.kind]) {
          number.innerHTML = glyph(card.kind);
        } else {
          number.textContent = String(i + 1);
        }
        const name = document.createElement("span");
        // At a flight's end the pin says which airport it is.
        const airport = card.flight && [card.flight.from, card.flight.to].find((place) => place?.lat === card.lat);
        name.textContent = airport ? airport.code || airport.name : card.name;
        pin.append(number, name);
        pin.addEventListener("click", (event) => { event.stopPropagation(); pickStop.current(card, "map"); });
        const marker = new maplibre.Marker({ element: pin, anchor: "left", offset: [-18, 0] })
          .setLngLat([card.lng, card.lat])
          .addTo(map);
        pins.current[card.id] = { marker, day: day.index, card };
      });
      // One curved line from each stop to the next, and along each flight.
      const line = (from, to) => routes.push({
        type: "Feature",
        properties: { day: day.index },
        geometry: { type: "LineString", coordinates: arc([from.lng, from.lat], [to.lng, to.lat]) },
      });
      for (let i = 1; i < stops.length; i++) {
        const [from, to] = [leaveFrom(stops[i - 1]), arriveAt(stops[i])];
        if (legBetween(stops[i - 1], stops[i]).mode) line(from, to);
      }
      for (const card of stops) {
        const { from, to } = card.flight || {};
        if (from?.lat == null || to?.lat == null) continue;
        line(from, to);
        // The card's own pin is at one end; this is the other one.
        const far = from.lat === card.lat && from.lng === card.lng ? to : from;
        const pin = document.createElement("button");
        pin.className = "pin event-pin";
        pin.setAttribute("aria-label", `${far.name}, ${far === from ? "where it leaves" : "where it lands"}: ${card.name}`);
        const face = document.createElement("b");
        face.innerHTML = glyph("flight");
        const name = document.createElement("span");
        name.textContent = far.code || far.name;
        pin.append(face, name);
        pin.addEventListener("click", (event) => { event.stopPropagation(); pickStop.current(card, "map"); });
        const marker = new maplibre.Marker({ element: pin, anchor: "left", offset: [-18, 0] }).setLngLat([far.lng, far.lat]).addTo(map);
        pins.current[`${card.id}:far`] = { marker, day: day.index, card, far: true };
      }
    }
    // Where the group is staying: one pin with a bed, for all the days it covers.
    for (const stay of stays) {
      const pin = document.createElement("button");
      pin.className = "pin event-pin";
      pin.setAttribute("aria-label", `${stay.name}, where the group is staying`);
      const face = document.createElement("b");
      face.innerHTML = glyph("stay");
      const name = document.createElement("span");
      name.textContent = stay.name;
      pin.append(face, name);
      pin.addEventListener("click", (event) => { event.stopPropagation(); pickStop.current(stay, "map"); });
      const marker = new maplibre.Marker({ element: pin, anchor: "left", offset: [-18, 0] }).setLngLat([stay.lng, stay.lat]).addTo(map);
      const lastDay = stay.day_index + Math.floor((stay.start_min + stay.duration_min) / 1440);
      pins.current[stay.id] = { marker, day: null, from: stay.day_index, to: lastDay, card: stay };
    }
    map.getSource("routes").setData({ type: "FeatureCollection", features: routes });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature]);

  // ----- show which day is in focus and which stop is selected or pointed at -----
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const [id, pin] of Object.entries(pins.current)) {
      const element = pin.marker.getElement();
      // A stay is on the map for every day it covers; a stop only for its own day.
      const onDay = pin.day === null ? focusDay >= pin.from && focusDay <= pin.to : pin.day === focusDay;
      element.classList.toggle("pin-dim", focusDay !== null && !onDay);
      element.classList.toggle("pin-named", pin.day !== null && pin.day === focusDay);
      element.classList.toggle("pin-active", id === activeId);
      element.classList.toggle("pin-hover", id === hoverId);
      element.classList.toggle("pin-changed", changed[id] === "moved"); // the stop that just moved
    }
    const strongIfFocused = (strong, faint, all) =>
      focusDay === null ? all : ["case", ["==", ["get", "day"], focusDay], strong, faint];
    // With a day picked, only that day's route is drawn.
    map.setPaintProperty("routes-line", "line-opacity", strongIfFocused(0.95, 0, 0.6));
    map.setPaintProperty("routes-edge", "line-opacity", strongIfFocused(0.9, 0, 0.5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature, focusDay, activeId, hoverId, changedKey]);

  // ----- an idea being tried on the map -----
  // For each day, the planned stop closest to the idea and how long the trip is.
  const reach = !trying ? [] : days.map((day) => {
    // (a place we could not find has no distance to anything, but still gets its days)
    const stops = located(trying) ? day.stops.filter((card) => located(card) && card.id !== trying.id) : [];
    if (stops.length === 0) return { day, stop: null };
    const stop = stops.reduce((best, card) => (distanceKm(trying, card) < distanceKm(trying, best) ? card : best));
    const leg = legBetween(trying, stop);
    return { day, stop, km: leg.km, minutes: leg.minutes, mode: leg.mode };
  });
  const closest = reach.filter((r) => r.stop).sort((a, b) => a.km - b.km)[0] || null;
  // The day it is on now, when it is a stop that was dragged here from the calendar.
  const tryingFrom = trying?.status === "scheduled" ? days.find((day) => day.index === trying.day_index) : null;
  const closestKey = closest ? `${closest.day.index}:${closest.stop.id}` : "";

  // Its pin (dashed, so it reads as "not in the plan yet") and a dashed line to the closest stop.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!map.getSource("try")) {
      map.addSource("try", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "try-line", type: "line", source: "try", layout: { "line-cap": "round" }, paint: { "line-color": "#0F3D2A", "line-width": 3, "line-dasharray": [0.5, 2] } });
    }
    const line = trying && closest
      ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[trying.lng, trying.lat], [closest.stop.lng, closest.stop.lat]] } }]
      : [];
    map.getSource("try").setData({ type: "FeatureCollection", features: line });
    if (!trying || !located(trying)) return;

    const pin = document.createElement("div");
    pin.className = "pin pin-try";
    const face = document.createElement("b");
    if (trying.image_url) {
      const photo = document.createElement("img");
      photo.src = trying.image_url;
      photo.alt = "";
      face.append(photo);
    } else {
      face.textContent = "?";
    }
    const name = document.createElement("span");
    name.textContent = trying.name;
    pin.append(face, name);
    const marker = new libRef.current.Marker({ element: pin, anchor: "left", offset: [-18, 0] }).setLngLat([trying.lng, trying.lat]).addTo(map);
    return () => marker.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, trying?.id, closestKey]);

  // ----- notice when the map's panel changes size (a view was switched on or off, the window was resized) -----
  useEffect(() => {
    if (!box.current) return;
    let wait;
    const watcher = new ResizeObserver(() => {
      clearTimeout(wait);
      wait = setTimeout(() => {
        mapRef.current?.resize();
        setSize(`${Math.round(box.current.clientWidth / 24)}x${Math.round(box.current.clientHeight / 24)}`);
      }, 180);
    });
    watcher.observe(box.current);
    return () => { clearTimeout(wait); watcher.disconnect(); };
  }, []);

  // ----- move the camera: to the selected stop, else to fit the day in focus, else the whole trip -----
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const wide = box.current.clientWidth >= 560;
    const short = box.current.clientHeight < 460; // a small laptop window: less room around the pins, less tilt
    const padding = wide && !short ? { top: 96, bottom: 70, left: 70, right: 110 } : { top: 64, bottom: 36, left: 44, right: 96 };

    // An idea is being tried: show it together with the day it is closest to.
    if (trying && !located(trying)) return;
    if (trying) {
      const around = new libRef.current.LngLatBounds();
      around.extend([trying.lng, trying.lat]);
      for (const pin of Object.values(pins.current)) {
        if (!pin.far && (!closest || pin.day === closest.day.index)) around.extend([pin.card.lng, pin.card.lat]);
      }
      const view = map.cameraForBounds(around, { padding: { ...padding, bottom: padding.bottom + 150 }, maxZoom: 15 });
      map.easeTo({ ...view, pitch: 0, bearing: 0, duration: 1200, essential: true });
      return;
    }

    const active = activeId && pins.current[activeId];
    const ends = active?.card.flight;
    if (ends?.from?.lat != null && ends?.to?.lat != null) {
      // A flight: show where it leaves and where it lands.
      const both = new libRef.current.LngLatBounds().extend([ends.from.lng, ends.from.lat]).extend([ends.to.lng, ends.to.lat]);
      map.easeTo({ ...map.cameraForBounds(both, { padding }), pitch: 0, bearing: 0, duration: 1300, essential: true });
      return;
    }
    if (active) {
      map.flyTo({
        center: [active.card.lng, active.card.lat],
        zoom: Math.max(map.getZoom(), 15),
        pitch: 54, bearing: -18, duration: 1500, essential: true,
      });
      return;
    }
    const bounds = new libRef.current.LngLatBounds();
    for (const pin of Object.values(pins.current)) {
      if (!pin.far && (focusDay === null || pin.day === focusDay)) bounds.extend([pin.card.lng, pin.card.lat]);
    }
    if (bounds.isEmpty()) return;
    const tilted = focusDay !== null && !short;
    const camera = map.cameraForBounds(bounds, { padding, maxZoom: 14.5, bearing: tilted ? -14 : 0 });
    map.easeTo({ ...camera, pitch: tilted ? 46 : 0, duration: 1300, essential: true });
     
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature, focusDay, activeId, size, trying?.id, closestKey]);

  return (
    <div className={ready ? "planmap planmap-ready" : "planmap"}>
      <div className="planmap-canvas" ref={box} />
      {!ready && <p className="planmap-loading">Loading the map <span className="dots"><i /><i /><i /></span></p>}

      {trying && (
        <div className="try-card" role="dialog" aria-label={`${trying.name} on the map`}>
          <div className="try-text">
            <strong>{trying.name}</strong>
            <span>
              {!located(trying)
                ? "We could not find where this is, so it has no pin yet. You can still pick its day."
                : closest
                ? `${tryingFrom ? `On ${weekday(tryingFrom)} now.` : "Not in the plan yet."} Closest to ${closest.stop.name} on ${weekday(closest.day)}: ${legText(closest.minutes, closest.mode)}.`
                : tryingFrom ? `On ${weekday(tryingFrom)} now.` : "Not in the plan yet."}
            </span>
          </div>
          <button className="try-close" onClick={onStopTrying} aria-label="Close">×</button>
          <div className="try-days" role="group" aria-label={suggesting ? "Suggest a day" : "Add to a day"}>
            <em>{suggesting ? "Suggest for" : tryingFrom ? "Move to" : "Add to"}</em>
            {reach.filter((r) => r.day !== tryingFrom).map((r) => (
              <button key={r.day.index} className={closest && r.day.index === closest.day.index ? "on" : ""} onClick={() => onTryDay(r.day.index)}>
                <i className="day-dot" style={{ "--day": dayColor(r.day.index) }} />
                {dayLabel(r.day)}
                {r.stop && <small>{formatSpan(r.minutes)}</small>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="daypick" role="group" aria-label="Jump to a day">
        <button className={focusDay === null ? "on" : ""} onClick={() => onPickDay(null)}>Whole trip</button>
        {days.length > 1 && days.filter((day) => day.stops.length > 0).map((day) => (
          <button key={day.index} className={focusDay === day.index ? "on" : ""} onClick={() => onPickDay(day.index)}>
            <i className="day-dot" style={{ "--day": dayColor(day.index) }} />
            {dayLabel(day)}
          </button>
        ))}
      </div>
    </div>
  );
}
