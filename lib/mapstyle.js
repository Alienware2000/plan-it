// Settings for the map: which base map to draw, and a fix that makes every
// place label English.

// A free vector base map (no key needed), drawn by the MapLibre library.
// "positron" is a quiet, light map, so the trip's pins and routes stand out.
export const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

// Our colours for the base map: soft blue water, soft green parks.
const COLORS = {
  background: ["background-color", "#f4f5f2"],
  water: ["fill-color", "#cfe1ee"],
  waterway: ["line-color", "#cfe1ee"],
  park: ["fill-color", "#dcebd6"],
  landcover_wood: ["fill-color", "#d3e6cd"],
  landuse_residential: ["fill-color", "#f0f1ee"],
  building: ["fill-color", "#e9eae6"],
};

// Sets the map up the way we want it once it has loaded:
//   - every place label in English (the base map would add the local
//     language too, Japanese in Tokyo); a place with no English or
//     Latin-letter name gets no label
//   - no road-number signs
//   - our colours
//   - buildings drawn in 3D, which shows when the map is tilted
export function prepareMap(map) {
  let firstLabel = null;
  for (const layer of map.getStyle().layers) {
    if (COLORS[layer.id]) map.setPaintProperty(layer.id, ...COLORS[layer.id]);
    if (layer.type !== "symbol") continue;
    if (!firstLabel) firstLabel = layer.id;
    if (layer.id.includes("shield")) {
      map.setLayoutProperty(layer.id, "visibility", "none");
    } else {
      map.setLayoutProperty(layer.id, "text-field", [
        "coalesce", ["get", "name:en"], ["get", "name:latin"], "",
      ]);
    }
  }
  map.addLayer(
    {
      id: "buildings-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13,
      paint: {
        "fill-extrusion-color": "#e3e5df",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.8,
      },
    },
    firstLabel // put the buildings underneath the labels
  );
}

// A gently curved line between two points, as a list of [lng, lat].
// The curve makes it clear the line shows the order of stops, not exact roads.
export function arc(from, to, steps = 24) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  // A control point pushed sideways from the middle of the straight line.
  const bend = 0.18;
  const cx = (x1 + x2) / 2 - (y2 - y1) * bend;
  const cy = (y1 + y2) / 2 + (x2 - x1) * bend;
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    points.push([
      (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t ** 2 * x2,
      (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t ** 2 * y2,
    ]);
  }
  return points;
}
