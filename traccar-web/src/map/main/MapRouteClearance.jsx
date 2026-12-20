import { useEffect, useId } from 'react';
import turfCircle from '@turf/circle';
import { map } from '../core/MapView';
import { findFonts, toMapCoordinates } from '../core/mapUtil';

const MAX_RING_RADIUS_METERS = 500;

const MapRouteClearance = ({ position, clearance }) => {
  const id = useId();
  const ringId = `${id}-ring`;
  const ringOutlineId = `${id}-ring-outline`;
  const lineId = `${id}-line`;
  const pointId = `${id}-point`;
  const labelId = `${id}-label`;

  useEffect(() => {
    map.addSource(id, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: ringId,
      source: id,
      type: 'fill',
      filter: ['==', ['get', 'kind'], 'radius'],
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 },
    });
    map.addLayer({
      id: ringOutlineId,
      source: id,
      type: 'line',
      filter: ['==', ['get', 'kind'], 'radius'],
      paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.7 },
    });
    map.addLayer({
      id: lineId,
      source: id,
      type: 'line',
      filter: ['==', ['get', 'kind'], 'connector'],
      paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2, 2] },
    });
    map.addLayer({
      id: pointId,
      source: id,
      type: 'circle',
      filter: ['==', ['get', 'kind'], 'boundary'],
      paint: {
        'circle-radius': 7,
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: labelId,
      source: id,
      type: 'symbol',
      filter: ['==', ['get', 'kind'], 'boundary'],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': findFonts(map),
        'text-size': 13,
        'text-offset': [0, 1.8],
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': '#1d2433',
        'text-halo-width': 2.5,
      },
    });

    return () => {
      [labelId, pointId, lineId, ringOutlineId, ringId].forEach((layerId) => {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
      });
      if (map.getSource(id)) map.removeSource(id);
    };
  }, [id, labelId, lineId, pointId, ringId, ringOutlineId]);

  useEffect(() => {
    const features = [];
    if (position && clearance) {
      const color = clearance.inside ? '#22c55e' : '#fb7185';
      const deviceCoordinates = toMapCoordinates(position.longitude, position.latitude);
      const boundaryCoordinates = toMapCoordinates(clearance.boundary[1], clearance.boundary[0]);
      if (clearance.meters > 2 && clearance.meters <= MAX_RING_RADIUS_METERS) {
        const ring = turfCircle([position.longitude, position.latitude], clearance.meters / 1000, {
          steps: 64,
          units: 'kilometers',
        });
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: ring.geometry.coordinates.map((line) =>
              line.map(([longitude, latitude]) => toMapCoordinates(longitude, latitude)),
            ),
          },
          properties: { kind: 'radius', color },
        });
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [deviceCoordinates, boundaryCoordinates] },
        properties: { kind: 'connector', color },
      });
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: boundaryCoordinates },
        properties: {
          kind: 'boundary',
          color,
          label: clearance.inside
            ? `≈ ${Math.round(clearance.meters)} m to route edge`
            : `≈ ${Math.round(clearance.meters)} m outside route`,
        },
      });
    }
    map.getSource(id)?.setData({ type: 'FeatureCollection', features });
  }, [id, position, clearance]);

  return null;
};

export default MapRouteClearance;
