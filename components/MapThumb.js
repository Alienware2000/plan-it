// A small still map centred on a place, built from ordinary map tiles.
// No map library needed: we work out which tiles surround the point and
// shift them so the point sits in the middle.

const TILE = 256;

export default function MapThumb({ lat, lng, zoom = 15, label }) {
  if (lat == null || lng == null) {
    return (
      <div className="mapthumb mapthumb-empty">
        <span>{label || "Location not confirmed yet"}</span>
      </div>
    );
  }

  // Standard web-map maths: where the point falls in tile coordinates.
  const scale = 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale;
  const tileX = Math.floor(x);
  const tileY = Math.floor(y);

  const tiles = [];
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      tiles.push({
        key: `${dx},${dy}`,
        // A plain grey street map with no labels, so nothing shows in the local language.
        src: `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${zoom}/${tileY + dy}/${tileX + dx}`,
        left: (tileX + dx - x) * TILE,
        top: (tileY + dy - y) * TILE,
      });
    }
  }

  return (
    <div className="mapthumb">
      <div className="mapthumb-tiles">
        {tiles.map((tile) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={tile.key} src={tile.src} alt="" width={TILE} height={TILE} draggable={false}
            style={{ left: tile.left, top: tile.top }} />
        ))}
      </div>
      <span className="mapthumb-pin" />
      <span className="mapthumb-credit">Map tiles © Esri</span>
    </div>
  );
}
