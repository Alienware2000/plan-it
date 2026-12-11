"use client";

// The map: one pin per scheduled stop, coloured by day and numbered in the
// order of that day. Uses the Leaflet map library with OpenStreetMap tiles.

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { formatTime } from "@/lib/cards";
import { dayColor } from "@/lib/itinerary";

// Clears the pins and draws one per stop. `fit` zooms the map to show them all.
function drawPins(L, map, pins, days, fit) {
  pins.clearLayers();
  const points = [];
  for (const day of days) {
    day.stops.forEach((card, i) => {
      if (card.lat == null || card.lng == null) return;
      points.push([card.lat, card.lng]);
      const icon = L.divIcon({
        className: "",
        html: `<span class="pin" style="background:${dayColor(day.index)}">${i + 1}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const weekday = day.date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
      const label = document.createElement("div");
      label.className = "pin-label";
      const name = document.createElement("strong");
      name.textContent = card.name;
      const when = document.createElement("span");
      when.textContent = `${weekday}, ${formatTime(card.start_min)}`;
      label.append(name, when);
      L.marker([card.lat, card.lng], { icon, title: card.name }).bindPopup(label).addTo(pins);
    });
  }
  if (fit && points.length > 0) map.fitBounds(points, { padding: [36, 36] });
}

export default function PlanMap({ days }) {
  const box = useRef(null);      // the <div> the map draws into
  const map = useRef(null);      // the Leaflet map
  const pins = useRef(null);     // the layer holding the pins

  // Start the map once. Leaflet needs the browser, so it is loaded here
  // and not at the top of the file.
  useEffect(() => {
    let cancelled = false;
    import("leaflet").then(({ default: L }) => {
      if (cancelled || map.current) return;
      map.current = L.map(box.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map.current);
      pins.current = L.layerGroup().addTo(map.current);
      drawPins(L, map.current, pins.current, days, true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw the pins whenever the plan changes.
  const signature = days.map((day) => day.stops.map((card) => card.id).join(",")).join("|");
  useEffect(() => {
    import("leaflet").then(({ default: L }) => {
      if (map.current) drawPins(L, map.current, pins.current, days, false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return (
    <div className="planmap">
      <div className="planmap-box" ref={box} />
      <ul className="planmap-key">
        {days.filter((day) => day.stops.length > 0).map((day) => (
          <li key={day.index}>
            <i className="day-dot" style={{ background: dayColor(day.index) }} />
            {day.date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}
          </li>
        ))}
      </ul>
    </div>
  );
}
