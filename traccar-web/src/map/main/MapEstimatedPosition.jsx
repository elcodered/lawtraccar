import { useEffect, useId, useRef } from 'react';
import { map } from '../core/MapView';
import { findFonts, toMapCoordinates } from '../core/mapUtil';

const EARTH_RADIUS = 6371008.8;
const MAX_ESTIMATE_AGE_MS = 3 * 60 * 1000;
const MAX_VISIBLE_AGE_MS = 10 * 60 * 1000;
const KNOTS_TO_METERS_PER_SECOND = 0.514444;
const CORRECTION_DURATION_MS = 2000;
const FRAME_INTERVAL_MS = 1000 / 30;

const estimatePosition = (position, now) => {
  const fixTime = new Date(position?.fixTime).getTime();
  const age = now - fixTime;
  const speed = Number(position?.speed) * KNOTS_TO_METERS_PER_SECOND;
  const course = Number(position?.course);
  const latitude = Number(position?.latitude);
  const longitude = Number(position?.longitude);

  if (
    position?.valid === false ||
    !Number.isFinite(fixTime) ||
    age < 0 ||
    age > MAX_VISIBLE_AGE_MS ||
    !Number.isFinite(speed) ||
    speed < 1 ||
    speed > 60 ||
    position?.course == null ||
    !Number.isFinite(course) ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  const bearing = (course * Math.PI) / 180;
  const latitudeRadians = (latitude * Math.PI) / 180;
  const longitudeRadians = (longitude * Math.PI) / 180;
  const angularDistance = (speed * Math.min(age, MAX_ESTIMATE_AGE_MS)) / 1000 / EARTH_RADIUS;
  const estimatedLatitude = Math.asin(
    Math.sin(latitudeRadians) * Math.cos(angularDistance) +
      Math.cos(latitudeRadians) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const estimatedLongitude =
    longitudeRadians +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latitudeRadians),
      Math.cos(angularDistance) - Math.sin(latitudeRadians) * Math.sin(estimatedLatitude),
    );

  return {
    confirmed: toMapCoordinates(longitude, latitude),
    estimated: toMapCoordinates(
      (((((estimatedLongitude * 180) / Math.PI + 180) % 360) + 360) % 360) - 180,
      (estimatedLatitude * 180) / Math.PI,
    ),
    ageSeconds: Math.floor(age / 1000),
    paused: age > MAX_ESTIMATE_AGE_MS,
    rotation: course,
  };
};

const MapEstimatedPosition = ({ position, onActiveChange }) => {
  const id = useId();
  const lineId = `${id}-line`;
  const markerId = `${id}-marker`;
  const fixId = `${id}-fix`;
  const labelId = `${id}-label`;
  const displayedPositionRef = useRef(null);
  const displayedDeviceIdRef = useRef(null);
  const activeRef = useRef(false);

  useEffect(() => {
    map.addSource(id, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: lineId,
      type: 'line',
      source: id,
      filter: ['==', ['get', 'kind'], 'estimateLine'],
      paint: {
        'line-color': '#ffb020',
        'line-width': 2,
        'line-dasharray': [2, 2],
      },
    });
    map.addLayer({
      id: fixId,
      type: 'circle',
      source: id,
      filter: ['==', ['get', 'kind'], 'confirmedPoint'],
      paint: {
        'circle-radius': 5,
        'circle-color': '#64748b',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: markerId,
      type: 'symbol',
      source: id,
      filter: ['==', ['get', 'kind'], 'estimatePoint'],
      layout: {
        'icon-image': 'movingDirection',
        'icon-size': 0.9,
        'icon-rotate': ['get', 'rotation'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
      },
    });
    map.addLayer({
      id: labelId,
      type: 'symbol',
      source: id,
      filter: ['==', ['get', 'kind'], 'estimatePoint'],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': findFonts(map),
        'text-size': 12,
        'text-offset': [0, 1.8],
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': '#6b4600',
        'text-halo-width': 2,
      },
    });

    return () => {
      [labelId, markerId, fixId, lineId].forEach((layerId) => {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
      });
      if (map.getSource(id)) map.removeSource(id);
    };
  }, [fixId, id, labelId, lineId, markerId]);

  useEffect(() => {
    if (displayedDeviceIdRef.current !== position?.deviceId) {
      displayedPositionRef.current = null;
      displayedDeviceIdRef.current = position?.deviceId;
    }

    const from = displayedPositionRef.current;
    const correctionStart = performance.now();
    let lastFrame = -Infinity;
    let frameId;

    const update = (frameTime) => {
      frameId = requestAnimationFrame(update);
      if (frameTime - lastFrame < FRAME_INTERVAL_MS) return;
      lastFrame = frameTime;

      const estimate = estimatePosition(position, Date.now());
      if (activeRef.current !== Boolean(estimate)) {
        activeRef.current = Boolean(estimate);
        onActiveChange(activeRef.current);
      }
      let coordinates = estimate?.estimated;
      if (coordinates && from) {
        const progress = Math.min(1, (frameTime - correctionStart) / CORRECTION_DURATION_MS);
        const easedProgress = progress * progress * (3 - 2 * progress);
        coordinates = [
          from[0] + (coordinates[0] - from[0]) * easedProgress,
          from[1] + (coordinates[1] - from[1]) * easedProgress,
        ];
      }
      displayedPositionRef.current = coordinates || null;

      const features = estimate
        ? [
            {
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: [estimate.confirmed, coordinates],
              },
              properties: { kind: 'estimateLine' },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: estimate.confirmed },
              properties: { kind: 'confirmedPoint' },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates },
              properties: {
                kind: 'estimatePoint',
                rotation: estimate.rotation,
                label: estimate.paused
                  ? `Estimate paused · GPS ${estimate.ageSeconds}s ago`
                  : `Estimated · GPS ${estimate.ageSeconds}s ago`,
              },
            },
          ]
        : [];
      map.getSource(id)?.setData({ type: 'FeatureCollection', features });
    };

    update(performance.now());
    return () => cancelAnimationFrame(frameId);
  }, [id, onActiveChange, position]);

  return null;
};

export default MapEstimatedPosition;
