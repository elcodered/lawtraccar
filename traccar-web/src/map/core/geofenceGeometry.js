export const GEOFENCE_AREA_SAFE_LENGTH = 100000;

const COORDINATE_PRECISION = 6;
const INITIAL_SIMPLIFY_TOLERANCE = 0.000001;

const roundCoordinates = (coordinates) => {
  if (typeof coordinates === 'number') {
    return Number(coordinates.toFixed(COORDINATE_PRECISION));
  }
  return coordinates.map(roundCoordinates);
};

const squaredSegmentDistance = (point, start, end) => {
  let x = start[0];
  let y = start[1];
  let deltaX = end[0] - x;
  let deltaY = end[1] - y;

  if (deltaX !== 0 || deltaY !== 0) {
    const projection =
      ((point[0] - x) * deltaX + (point[1] - y) * deltaY) / (deltaX * deltaX + deltaY * deltaY);
    if (projection > 1) {
      x = end[0];
      y = end[1];
    } else if (projection > 0) {
      x += deltaX * projection;
      y += deltaY * projection;
    }
  }

  deltaX = point[0] - x;
  deltaY = point[1] - y;
  return deltaX * deltaX + deltaY * deltaY;
};

const simplifyLineSection = (coordinates, first, last, squaredTolerance, simplified) => {
  let furthestIndex;
  let furthestDistance = squaredTolerance;

  for (let index = first + 1; index < last; index += 1) {
    const distance = squaredSegmentDistance(
      coordinates[index],
      coordinates[first],
      coordinates[last],
    );
    if (distance > furthestDistance) {
      furthestIndex = index;
      furthestDistance = distance;
    }
  }

  if (furthestIndex !== undefined) {
    if (furthestIndex - first > 1) {
      simplifyLineSection(coordinates, first, furthestIndex, squaredTolerance, simplified);
    }
    simplified.push(coordinates[furthestIndex]);
    if (last - furthestIndex > 1) {
      simplifyLineSection(coordinates, furthestIndex, last, squaredTolerance, simplified);
    }
  }
};

const simplifyLine = (coordinates, tolerance) => {
  if (coordinates.length <= 2) {
    return coordinates;
  }

  const last = coordinates.length - 1;
  const simplified = [coordinates[0]];
  simplifyLineSection(coordinates, 0, last, tolerance * tolerance, simplified);
  simplified.push(coordinates[last]);
  return simplified;
};

const countCoordinates = (geometry) =>
  geometry.type === 'MultiLineString'
    ? geometry.coordinates.reduce((total, line) => total + line.length, 0)
    : geometry.coordinates.length;

export const fitGeofenceGeometry = (geometry, serialize) => {
  let fittedGeometry = {
    ...geometry,
    coordinates: roundCoordinates(geometry.coordinates),
  };
  const originalCoordinateCount = countCoordinates(fittedGeometry);
  let area = serialize(fittedGeometry);

  if (['LineString', 'MultiLineString'].includes(fittedGeometry.type)) {
    let tolerance = INITIAL_SIMPLIFY_TOLERANCE;
    while (area.length > GEOFENCE_AREA_SAFE_LENGTH && countCoordinates(fittedGeometry) > 2) {
      const coordinates =
        fittedGeometry.type === 'MultiLineString'
          ? fittedGeometry.coordinates.map((line) => simplifyLine(line, tolerance))
          : simplifyLine(fittedGeometry.coordinates, tolerance);
      if (JSON.stringify(coordinates) === JSON.stringify(fittedGeometry.coordinates)) {
        break;
      }
      fittedGeometry = {
        ...fittedGeometry,
        coordinates,
      };
      area = serialize(fittedGeometry);
      tolerance *= 2;
    }
  }

  return {
    area,
    geometry: fittedGeometry,
    simplified: countCoordinates(fittedGeometry) < originalCoordinateCount,
  };
};
