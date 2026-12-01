export type MapProjectionStop = {
  id: string;
  lat: number;
  lon: number;
};

export type MapProjectionBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  west: number;
  east: number;
  south: number;
  north: number;
};

export type OsmRasterTile = {
  key: string;
  src: string;
  x: number;
  y: number;
  zoom: number;
  left: number;
  top: number;
  size: number;
};

export type OsmRasterLayer = {
  zoom: number;
  scale: number;
  tiles: OsmRasterTile[];
};

const TAU = Math.PI * 2;
const TILE_SIZE = 256;
const VIEW_WIDTH = 1000;
const VIEW_HEIGHT = 600;
const MAX_OSM_ZOOM = 19;

export function mercatorX(longitude: number) {
  return longitude * Math.PI / 180;
}

export function mercatorY(latitude: number) {
  const radians = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180;
  return Math.log(Math.tan(Math.PI / 4 + radians / 2));
}

export function inverseMercatorY(value: number) {
  return (2 * Math.atan(Math.exp(value)) - Math.PI / 2) * 180 / Math.PI;
}

/**
 * Calculate a Web Mercator viewport shared by the OSM raster tiles and pins.
 * The tile layer below uses the exact same continuous world-pixel transform.
 */
export function makeMapBounds(
  stops: readonly MapProjectionStop[],
  zoomFactor = 1,
  focusStopId = '',
): MapProjectionBounds {
  if (stops.length === 0) {
    throw new Error('At least one map stop is required.');
  }

  const xs = stops.map((stop) => mercatorX(stop.lon));
  const ys = stops.map((stop) => mercatorY(stop.lat));
  const minStopX = Math.min(...xs);
  const maxStopX = Math.max(...xs);
  const minStopY = Math.min(...ys);
  const maxStopY = Math.max(...ys);
  const focusStop = zoomFactor > 1.001 ? stops.find((stop) => stop.id === focusStopId) : undefined;
  const centerX = focusStop ? mercatorX(focusStop.lon) : (minStopX + maxStopX) / 2;
  const centerY = focusStop ? mercatorY(focusStop.lat) : (minStopY + maxStopY) / 2;

  // About a 5 km minimum initial width. The screen and map share a 5:3 aspect.
  let spanX = Math.max(maxStopX - minStopX, 0.00075) * 1.28;
  let spanY = Math.max(maxStopY - minStopY, 0.00045) * 1.28;
  const targetAspect = VIEW_WIDTH / VIEW_HEIGHT;
  if (spanX / spanY < targetAspect) spanX = spanY * targetAspect;
  else spanY = spanX / targetAspect;

  const safeZoom = Math.max(1, Math.min(40, zoomFactor));
  spanX /= safeZoom;
  spanY /= safeZoom;
  const minX = centerX - spanX / 2;
  const maxX = centerX + spanX / 2;
  const minY = centerY - spanY / 2;
  const maxY = centerY + spanY / 2;

  return {
    minX,
    maxX,
    minY,
    maxY,
    west: minX * 180 / Math.PI,
    east: maxX * 180 / Math.PI,
    south: inverseMercatorY(minY),
    north: inverseMercatorY(maxY),
  };
}

export function pointOnMap(
  stop: MapProjectionStop,
  bounds: MapProjectionBounds,
) {
  return {
    x: ((mercatorX(stop.lon) - bounds.minX) / (bounds.maxX - bounds.minX)) * VIEW_WIDTH,
    y: ((bounds.maxY - mercatorY(stop.lat)) / (bounds.maxY - bounds.minY)) * VIEW_HEIGHT,
  };
}

/**
 * Build a raster tile grid in the exact same Web Mercator pixel space as
 * pointOnMap. OSM's export/embed iframe snaps its zoom to whole tile levels
 * and silently changes the requested bbox, which makes HTML pin overlays
 * drift over the map. Individual tiles avoid that independent viewport.
 */
export function makeOsmTiles(bounds: MapProjectionBounds): OsmRasterLayer {
  const spanX = bounds.maxX - bounds.minX;
  const targetZoom = Math.log2((VIEW_WIDTH * TAU) / (TILE_SIZE * spanX));
  const zoom = Math.max(0, Math.min(MAX_OSM_ZOOM, Math.floor(targetZoom)));
  const worldTiles = 2 ** zoom;
  const worldPixels = worldTiles * TILE_SIZE;

  const westPixel = ((bounds.minX + Math.PI) / TAU) * worldPixels;
  const northPixel = ((Math.PI - bounds.maxY) / TAU) * worldPixels;
  const spanPixelX = (spanX / TAU) * worldPixels;
  const scale = VIEW_WIDTH / spanPixelX;
  const spanPixelY = ((bounds.maxY - bounds.minY) / TAU) * worldPixels;

  const firstTileX = Math.floor(westPixel / TILE_SIZE);
  const lastTileX = Math.floor((westPixel + spanPixelX - 1e-9) / TILE_SIZE);
  const firstTileY = Math.floor(northPixel / TILE_SIZE);
  const lastTileY = Math.floor((northPixel + spanPixelY - 1e-9) / TILE_SIZE);
  const tiles: OsmRasterTile[] = [];

  for (let tileY = firstTileY; tileY <= lastTileY; tileY += 1) {
    if (tileY < 0 || tileY >= worldTiles) continue;
    for (let tileX = firstTileX; tileX <= lastTileX; tileX += 1) {
      const wrappedX = ((tileX % worldTiles) + worldTiles) % worldTiles;
      tiles.push({
        key: zoom + '/' + wrappedX + '/' + tileY,
        src: 'https://tile.openstreetmap.org/' + zoom + '/' + wrappedX + '/' + tileY + '.png',
        x: wrappedX,
        y: tileY,
        zoom,
        left: (tileX * TILE_SIZE - westPixel) * scale,
        top: (tileY * TILE_SIZE - northPixel) * scale,
        size: TILE_SIZE * scale,
      });
    }
  }

  return { zoom, scale, tiles };
}
