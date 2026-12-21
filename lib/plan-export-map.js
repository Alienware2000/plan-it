// A hidden map used only for exporting: the picture of the whole trip in the
// PDF, and the frames of the video. It is separate from the map on the Plan
// tab, so exporting never disturbs what is on screen.
//
// Every stop is a numbered dot in its day's colour, joined by that day's
// route line. Browser only (it needs a page to draw into).

import { MAP_STYLE, arc, prepareMap } from "./mapstyle";

// The map must credit where its data comes from wherever it is shown.
export const MAP_CREDIT = "Map: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors";

// Every summary item that gets a dot, in trip order.
export function mapItems(summary) {
  return summary.days.flatMap((day) => day.items.filter((item) => item.onMap));
}

// Makes the hidden map and waits until it has loaded.
//   summary  the plan (lib/plan-summary.js)
//   width, height  its size in CSS pixels
//   pixelRatio     2 gives a sharper picture (the canvas is twice the size)
//   dotRadius      how big the numbered dots are (bigger for the video)
// Returns { map, canvas, fitAll, whenSettled, showActive, remove }.
// Throws when the map cannot be made (no WebGL) or does not load in time.
export async function makeExportMap(summary, { width, height, pixelRatio = 1, dotRadius = 12, timeoutMs = 15000 }) {
  const maplibre = (await import("maplibre-gl")).default;
  const items = mapItems(summary);

  // The map draws into a box parked off the left edge of the screen.
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:${height}px;pointer-events:none;`;
  document.body.append(box);

  let map;
  try {
    map = new maplibre.Map({
      container: box,
      style: MAP_STYLE,
      center: items[0] ? [items[0].lng, items[0].lat] : [0, 20],
      zoom: items[0] ? 11 : 1.5,
      interactive: false,
      attributionControl: false,   // the credit is written onto the export itself
      fadeDuration: 0,             // tiles and labels appear at once, with no fade to wait for
      pixelRatio,
      canvasContextAttributes: { preserveDrawingBuffer: true }, // so the canvas can be copied into a picture
    });
  } catch (problem) {
    box.remove();
    throw problem;
  }

  const remove = () => { map.remove(); box.remove(); };

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The map took too long to load.")), timeoutMs);
      map.once("load", () => { clearTimeout(timer); resolve(); });
      // If the base map itself cannot be fetched (no connection), stop waiting.
      map.on("error", (event) => { if (!map.isStyleLoaded()) { clearTimeout(timer); reject(event.error || new Error("The map did not load.")); } });
    });
  } catch (problem) {
    remove();
    throw problem;
  }

  prepareMap(map);

  // One curved line from each stop to the next, per day.
  const routes = [];
  for (const day of summary.days) {
    const stops = day.items.filter((item) => item.onMap);
    for (let i = 1; i < stops.length; i++) {
      routes.push({
        type: "Feature",
        properties: { color: day.color },
        geometry: { type: "LineString", coordinates: arc([stops[i - 1].lng, stops[i - 1].lat], [stops[i].lng, stops[i].lat]) },
      });
    }
  }
  const dots = items.map((item) => ({
    type: "Feature",
    properties: { color: item.color, label: String(item.number) },
    geometry: { type: "Point", coordinates: [item.lng, item.lat] },
  }));

  map.addSource("export-routes", { type: "geojson", data: { type: "FeatureCollection", features: routes } });
  map.addSource("export-active", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addSource("export-stops", { type: "geojson", data: { type: "FeatureCollection", features: dots } });
  const round = { "line-cap": "round", "line-join": "round" };
  map.addLayer({ id: "export-routes-edge", type: "line", source: "export-routes", layout: round, paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.7 } });
  map.addLayer({ id: "export-routes-line", type: "line", source: "export-routes", layout: round, paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0.9 } });
  // A soft halo under the stop the video is visiting.
  map.addLayer({ id: "export-active-halo", type: "circle", source: "export-active", paint: { "circle-radius": dotRadius * 2.4, "circle-color": ["get", "color"], "circle-opacity": 0.22, "circle-stroke-color": ["get", "color"], "circle-stroke-width": 2, "circle-stroke-opacity": 0.6, "circle-pitch-alignment": "map" } });
  map.addLayer({ id: "export-stops-dot", type: "circle", source: "export-stops", paint: { "circle-radius": dotRadius, "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 } });
  map.addLayer({
    id: "export-stops-number", type: "symbol", source: "export-stops",
    layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": dotRadius + 1, "text-allow-overlap": true, "text-ignore-placement": true },
    paint: { "text-color": "#ffffff" },
  });

  // Resolves once the map has finished drawing (tiles in), or after maxMs.
  const whenSettled = (maxMs) => new Promise((resolve) => {
    const timer = setTimeout(resolve, maxMs);
    map.once("idle", () => { clearTimeout(timer); resolve(); });
  });

  // Points the camera at the whole trip. `padding` keeps the dots clear of
  // anything drawn over the map; `duration` 0 jumps there with no animation.
  function fitAll({ padding = 60, duration = 0 } = {}) {
    if (items.length === 0) return;
    const bounds = new maplibre.LngLatBounds();
    for (const item of items) bounds.extend([item.lng, item.lat]);
    const camera = map.cameraForBounds(bounds, { padding, maxZoom: 14 });
    if (!camera) return;
    // Flat, north up, and with no padding left over from an earlier move.
    const view = { ...camera, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } };
    if (duration > 0) map.easeTo({ ...view, duration, essential: true });
    else map.jumpTo(view);
  }

  // Puts the halo on one stop, or takes it away with null.
  function showActive(item) {
    const features = item && item.onMap
      ? [{ type: "Feature", properties: { color: item.color }, geometry: { type: "Point", coordinates: [item.lng, item.lat] } }]
      : [];
    map.getSource("export-active").setData({ type: "FeatureCollection", features });
  }

  return { map, canvas: map.getCanvas(), fitAll, whenSettled, showActive, remove };
}
