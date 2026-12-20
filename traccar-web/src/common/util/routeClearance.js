import { parse } from 'wellknown';

const EARTH_RADIUS = 6371008.8;
const RADIANS = Math.PI / 180;
const DEFAULT_LINE_DISTANCE = 25;

const project = ([latitude, longitude], origin) => ({
  x: (longitude - origin.latitudeLongitude[1]) * origin.longitudeScale,
  y: (latitude - origin.latitudeLongitude[0]) * origin.latitudeScale,
});

const unproject = ({ x, y }, origin) => [
  origin.latitudeLongitude[0] + y / origin.latitudeScale,
  origin.latitudeLongitude[1] + x / origin.longitudeScale,
];

const closestOnSegment = (start, end) => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared
    ? Math.max(0, Math.min(1, -(start.x * dx + start.y * dy) / lengthSquared))
    : 0;
  const x = start.x + fraction * dx;
  const y = start.y + fraction * dy;
  return { x, y, distance: Math.hypot(x, y), tangentX: dx, tangentY: dy };
};

const closestOnLines = (lines, origin) => {
  let closest = null;
  lines.forEach((line) => {
    for (let index = 1; index < line.length; index += 1) {
      const candidate = closestOnSegment(
        project(line[index - 1], origin),
        project(line[index], origin),
      );
      if (!closest || candidate.distance < closest.distance) {
        closest = candidate;
      }
    }
  });
  return closest;
};

const pointInRing = (point, ring) => {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const first = ring[index];
    const second = ring[previous];
    if (
      first[0] > point[0] !== second[0] > point[0] &&
      point[1] <
        ((second[1] - first[1]) * (point[0] - first[0])) / (second[0] - first[0]) + first[1]
    ) {
      inside = !inside;
    }
  }
  return inside;
};

const measureLine = (geofence, geometry, origin) => {
  const lines = geometry.type === 'MultiLineString' ? geometry.coordinates : [geometry.coordinates];
  const nearest = closestOnLines(lines, origin);
  if (!nearest) return null;

  const configuredWidth = Number(geofence.attributes?.polylineDistance);
  const width =
    Number.isFinite(configuredWidth) && configuredWidth >= 0
      ? configuredWidth
      : DEFAULT_LINE_DISTANCE;
  const directionLength = nearest.distance;
  const tangentLength = Math.hypot(nearest.tangentX, nearest.tangentY);
  const direction =
    directionLength > 0.001
      ? { x: -nearest.x / directionLength, y: -nearest.y / directionLength }
      : tangentLength > 0
        ? { x: -nearest.tangentY / tangentLength, y: nearest.tangentX / tangentLength }
        : { x: 1, y: 0 };
  const boundary = {
    x: nearest.x + direction.x * width,
    y: nearest.y + direction.y * width,
  };
  return {
    inside: nearest.distance <= width,
    meters: Math.abs(width - nearest.distance),
    boundary: unproject(boundary, origin),
    routeWidth: width,
  };
};

const measurePolygon = (geometry, origin) => {
  const nearest = closestOnLines(geometry.coordinates, origin);
  if (!nearest) return null;
  const inside = geometry.coordinates.reduce(
    (value, ring) => (pointInRing(origin.latitudeLongitude, ring) ? !value : value),
    false,
  );
  return {
    inside,
    meters: nearest.distance,
    boundary: unproject(nearest, origin),
  };
};

const measureCircle = (area, origin) => {
  const values = area.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
  if (!values || values.length < 3) return null;
  const [latitude, longitude, radius] = values;
  if (!Number.isFinite(radius) || radius <= 0) return null;
  const center = project([latitude, longitude], origin);
  const centerDistance = Math.hypot(center.x, center.y);
  const direction =
    centerDistance > 0.001
      ? { x: -center.x / centerDistance, y: -center.y / centerDistance }
      : { x: 1, y: 0 };
  return {
    inside: centerDistance <= radius,
    meters: Math.abs(radius - centerDistance),
    boundary: unproject(
      { x: center.x + direction.x * radius, y: center.y + direction.y * radius },
      origin,
    ),
  };
};

export const getRouteClearance = (position, geofenceIds, geofences) => {
  const latitude = Number(position?.latitude);
  const longitude = Number(position?.longitude);
  if (
    !position ||
    position.valid === false ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  const origin = {
    latitudeLongitude: [latitude, longitude],
    latitudeScale: EARTH_RADIUS * RADIANS,
    longitudeScale: EARTH_RADIUS * RADIANS * Math.cos(latitude * RADIANS),
  };
  let best = null;
  geofenceIds.forEach((id) => {
    const geofence = geofences[id];
    if (!geofence?.area) return;
    let measurement;
    try {
      if (geofence.area.startsWith('CIRCLE')) {
        measurement = measureCircle(geofence.area, origin);
      } else {
        const geometry = parse(geofence.area);
        if (geometry?.type === 'LineString' || geometry?.type === 'MultiLineString') {
          measurement = measureLine(geofence, geometry, origin);
        } else if (geometry?.type === 'Polygon') {
          measurement = measurePolygon(geometry, origin);
        }
      }
    } catch {
      return;
    }
    if (
      measurement &&
      (!best ||
        (measurement.inside && !best.inside) ||
        (measurement.inside === best.inside &&
          (measurement.inside
            ? measurement.meters > best.meters
            : measurement.meters < best.meters)))
    ) {
      best = { ...measurement, geofenceId: geofence.id, geofenceName: geofence.name };
    }
  });
  return best;
};
