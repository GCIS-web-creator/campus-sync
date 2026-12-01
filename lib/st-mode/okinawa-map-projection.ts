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
 * Calculate a Web Mercator viewport. The same projected bounds are used by
 * both the OSM iframe and the pin overlay so markers cannot drift while zooming.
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

  // About 5 km minimum initial width; the old 0.015 rad minimum was ~95 km
  // and made nearby locations look unnecessarily far apart.
  let spanX = Math.max(maxStopX - minStopX, 0.00075) * 1.28;
  let spanY = Math.max(maxStopY - minStopY, 0.00045) * 1.28;
  const targetAspect = 5 / 3;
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
    x: ((mercatorX(stop.lon) - bounds.minX) / (bounds.maxX - bounds.minX)) * 1000,
    y: ((bounds.maxY - mercatorY(stop.lat)) / (bounds.maxY - bounds.minY)) * 600,
  };
}
