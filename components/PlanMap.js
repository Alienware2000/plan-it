"use client";

// The map view of the plan. The map fills the space; the itinerary floats
// over it as a panel (a sheet of cards on a phone).
//
//   - Day buttons choose "All days" or one day. The camera glides to fit.
//   - Each stop is a numbered pin in its day's colour, joined by a route line.
//   - Clicking a stop in the panel flies to its pin; clicking a pin selects
//     the stop in the panel.
//
// Drawn with the MapLibre library. All map labels are in English.

import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { formatSpan, formatTime } from "@/lib/cards";
import { dayColor } from "@/lib/itinerary";
import { MAP_STYLE, arc, prepareMap } from "@/lib/mapstyle";

const AMBITION = { free: "Free day", light: "Light day", balanced: "Balanced day", packed: "Packed day" };

const weekday = (day, length = "long") => day.date.toLocaleDateString("en-US", { weekday: length, timeZone: "UTC" });
const monthDay = (day) => day.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const located = (card) => card.lat != null && card.lng != null;

export default function PlanMap({ days }) {
  const box = useRef(null);       // the <div> the map draws into
  const mapRef = useRef(null);    // the MapLibre map
  const libRef = useRef(null);    // the MapLibre library, once loaded
  const markers = useRef({});     // card id -> its pin on the map
  const [ready, setReady] = useState(false);
  const [picked, setPicked] = useState(null);  // a day index, or null for all days
  const [active, setActive] = useState(null);  // the selected stop's card id

  const shownDays = days.filter((day) => day.stops.length > 0 && (picked === null || day.index === picked));
  const pickedDay = picked === null ? null : days.find((day) => day.index === picked);
  // Changes whenever the stops or their order change, so we know when to redraw.
  const signature = days.map((day) => day.stops.map((card) => card.id).join(",")).join("|");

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
          paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": ["get", "opacity"] },
        });
        map.addLayer({
          id: "routes-line", type: "line", source: "routes",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ["get", "color"], "line-width": 4.5, "line-opacity": ["get", "opacity"] },
        });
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

  // ----- draw pins and routes, and move the camera, when the plan or the chosen day changes -----
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const maplibre = libRef.current;

    // Pins.
    Object.values(markers.current).forEach((marker) => marker.remove());
    markers.current = {};
    const bounds = new maplibre.LngLatBounds();
    const routes = [];
    for (const day of shownDays) {
      const stops = day.stops.filter(located);
      stops.forEach((card, i) => {
        const pin = document.createElement("button");
        pin.className = "pin";
        pin.style.setProperty("--pin", dayColor(day.index));
        pin.setAttribute("aria-label", `${card.name}, ${weekday(day)} ${formatTime(card.start_min)}`);
        const number = document.createElement("b");
        number.textContent = String(i + 1);
        const name = document.createElement("span");
        name.textContent = card.name;
        pin.append(number, name);
        pin.addEventListener("click", (event) => { event.stopPropagation(); select(card); });
        markers.current[card.id] = new maplibre.Marker({ element: pin, anchor: "left", offset: [-15, 0] })
          .setLngLat([card.lng, card.lat])
          .addTo(map);
        bounds.extend([card.lng, card.lat]);
      });
      // One curved line from each stop to the next.
      for (let i = 1; i < stops.length; i++) {
        routes.push({
          type: "Feature",
          properties: { color: dayColor(day.index), opacity: picked === null ? 0.55 : 0.95 },
          geometry: { type: "LineString", coordinates: arc([stops[i - 1].lng, stops[i - 1].lat], [stops[i].lng, stops[i].lat]) },
        });
      }
    }
    map.getSource("routes").setData({ type: "FeatureCollection", features: routes });

    // Camera: fit everything shown, leaving room for the panel. One day is shown tilted.
    if (!bounds.isEmpty()) {
      const tilted = picked !== null;
      const camera = map.cameraForBounds(bounds, { padding: panelPadding(), maxZoom: 14.5, bearing: tilted ? -14 : 0 });
      map.easeTo({ ...camera, pitch: tilted ? 50 : 0, duration: 1400 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature, picked]);

  // ----- show which pin is selected, and name the pins when one day is shown -----
  useEffect(() => {
    for (const [id, marker] of Object.entries(markers.current)) {
      const pin = marker.getElement();
      pin.classList.toggle("pin-named", picked !== null);
      pin.classList.toggle("pin-active", id === active);
    }
  }, [ready, signature, picked, active]);

  // Space to keep clear of the floating panel: on the left on a laptop, at the bottom on a phone.
  function panelPadding() {
    const wide = window.innerWidth >= 900;
    return wide
      ? { top: 70, bottom: 70, left: 440, right: 90 }
      : { top: 80, bottom: 200, left: 50, right: 50 };
  }

  // Selects a stop: highlights it and flies the camera to it.
  function select(card) {
    setActive(card.id);
    mapRef.current?.flyTo({
      center: [card.lng, card.lat],
      zoom: Math.max(mapRef.current.getZoom(), 14.6),
      pitch: 52,
      padding: panelPadding(),
      duration: 1300,
    });
    document.getElementById(`mapstop-${card.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }

  function pickDay(index) {
    setActive(null);
    setPicked(index);
  }

  return (
    <div className="planmap">
      <div className="planmap-canvas" ref={box} />
      {!ready && <p className="planmap-loading">Loading the map <span className="dots"><i /><i /><i /></span></p>}

      <aside className="mappanel">
        <div className="daypick" role="group" aria-label="Days to show">
          <button className={picked === null ? "on" : ""} onClick={() => pickDay(null)}>All days</button>
          {days.filter((day) => day.stops.length > 0).map((day) => (
            <button key={day.index} className={picked === day.index ? "on" : ""} onClick={() => pickDay(day.index)}>
              <i className="day-dot" style={{ background: dayColor(day.index) }} />
              {weekday(day, "short")}
            </button>
          ))}
        </div>

        {pickedDay && (
          <p className="mappanel-sum">
            {AMBITION[pickedDay.score]}, {pickedDay.stops.length} {pickedDay.stops.length === 1 ? "stop" : "stops"}
            {pickedDay.travel > 0 && `, ${formatSpan(pickedDay.travel)} of travel`}
          </p>
        )}

        <div className="mapstops">
          {shownDays.map((day) => (
            <section key={day.index}>
              {picked === null && (
                <button className="mapstops-day" onClick={() => pickDay(day.index)}>
                  <strong>{weekday(day)}</strong>
                  <span>{monthDay(day)}, {day.stops.length} {day.stops.length === 1 ? "stop" : "stops"}</span>
                </button>
              )}
              <ol>
                {day.stops.map((card, i) => (
                  <li key={card.id}>
                    {i > 0 && <p className="maphop">{formatSpan(card.travel_min)}</p>}
                    <button
                      id={`mapstop-${card.id}`}
                      className={active === card.id ? "mapstop on" : "mapstop"}
                      onClick={() => select(card)}
                      disabled={!located(card)}
                    >
                      <b style={{ background: dayColor(day.index) }}>{i + 1}</b>
                      <span className="mapstop-text">
                        <strong>{card.name}</strong>
                        <span>{formatTime(card.start_min)}, {[card.area, formatSpan(card.duration_min)].filter(Boolean).join(", ")}</span>
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {card.image_url && <img className="mapstop-photo" src={card.image_url} alt="" loading="lazy" />}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </aside>
    </div>
  );
}
