import { useId, useCallback, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { map } from './core/MapView';
import { formatTime } from '../common/util/formatter';
import { useAttributePreference } from '../common/util/preferences';
import { findFonts, fromMapCoordinates, toMapCoordinates } from './core/mapUtil';
import { isVehicleMoving } from '../common/util/vehicleState';
import { getGeofenceCompliance } from '../common/util/geofenceAssignments';

const MapPositions = ({
  positions,
  onMapClick,
  onMarkerClick,
  titleField,
  disabled,
  geofenceAssignments = {},
  hideSelectedPosition = false,
}) => {
  const id = useId();
  const selected = `${id}-selected`;

  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const iconScale = useAttributePreference('iconScale', desktop ? 0.75 : 1);

  const devices = useSelector((state) => state.devices.items);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const createFeature = useCallback(
    (devices, position) => {
      const device = devices[position.deviceId];
      const moving = isVehicleMoving(position);
      return {
        id: position.id,
        deviceId: position.deviceId,
        name: device.name,
        fixTime: formatTime(position.fixTime, 'seconds'),
        rotation: position.course,
        moving,
        outOfRoute:
          getGeofenceCompliance(position, geofenceAssignments[position.deviceId]) === 'outOfRoute',
      };
    },
    [geofenceAssignments],
  );

  const onMouseEnter = () => (map.getCanvas().style.cursor = 'pointer');
  const onMouseLeave = () => (map.getCanvas().style.cursor = '');

  const onMapClickCallback = useCallback(
    (event) => {
      if (!event.defaultPrevented && onMapClick) {
        const [longitude, latitude] = fromMapCoordinates(event.lngLat.lng, event.lngLat.lat);
        onMapClick(latitude, longitude);
      }
    },
    [onMapClick],
  );

  const onMarkerClickCallback = useCallback(
    (event) => {
      if (disabledRef.current) return;
      event.preventDefault();
      const feature = event.features[0];
      if (onMarkerClick) {
        onMarkerClick(feature.properties.id, feature.properties.deviceId);
      }
    },
    [onMarkerClick],
  );

  useEffect(() => {
    map.addSource(id, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [],
      },
      cluster: false,
    });
    map.addSource(selected, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [],
      },
    });
    [id, selected].forEach((source) => {
      const trackedLabel = `tracked-label-${source}`;
      const routeAlert = `route-alert-${source}`;
      map.addLayer({
        id: source,
        type: 'symbol',
        source,
        layout: {
          'icon-image': ['case', ['get', 'moving'], 'movingDirection', 'stationaryDirection'],
          'icon-size': iconScale,
          'icon-allow-overlap': true,
          'icon-rotate': ['get', 'rotation'],
          'icon-rotation-alignment': 'map',
          'symbol-sort-key': ['get', 'id'],
        },
      });
      map.addLayer({
        id: trackedLabel,
        type: 'symbol',
        source,
        layout: {
          'icon-image': ['case', ['get', 'moving'], 'movingLabel', 'stationaryLabel'],
          'icon-size': iconScale,
          'icon-allow-overlap': true,
          'text-field': ['get', titleField || 'name'],
          'text-allow-overlap': true,
          'text-font': findFonts(map),
          'text-size': 14,
          'symbol-sort-key': ['get', 'id'],
        },
        paint: {
          'icon-translate': [0, 38 * iconScale],
          'icon-translate-anchor': 'viewport',
          'text-color': '#ffffff',
          'text-translate': [0, 38 * iconScale],
          'text-translate-anchor': 'viewport',
        },
      });
      map.addLayer({
        id: routeAlert,
        type: 'circle',
        source,
        filter: ['==', ['get', 'outOfRoute'], true],
        paint: {
          'circle-radius': 7,
          'circle-color': theme.palette.error.main,
          'circle-stroke-color': theme.palette.common.white,
          'circle-stroke-width': 2,
          'circle-translate': [18 * iconScale, -18 * iconScale],
          'circle-translate-anchor': 'viewport',
        },
      });

      map.on('mouseenter', source, onMouseEnter);
      map.on('mouseleave', source, onMouseLeave);
      map.on('click', source, onMarkerClickCallback);
      map.on('mouseenter', trackedLabel, onMouseEnter);
      map.on('mouseleave', trackedLabel, onMouseLeave);
      map.on('click', trackedLabel, onMarkerClickCallback);
      map.on('mouseenter', routeAlert, onMouseEnter);
      map.on('mouseleave', routeAlert, onMouseLeave);
      map.on('click', routeAlert, onMarkerClickCallback);
    });
    map.on('click', onMapClickCallback);

    return () => {
      map.off('click', onMapClickCallback);

      [id, selected].forEach((source) => {
        const trackedLabel = `tracked-label-${source}`;
        const routeAlert = `route-alert-${source}`;
        map.off('mouseenter', source, onMouseEnter);
        map.off('mouseleave', source, onMouseLeave);
        map.off('click', source, onMarkerClickCallback);
        map.off('mouseenter', trackedLabel, onMouseEnter);
        map.off('mouseleave', trackedLabel, onMouseLeave);
        map.off('click', trackedLabel, onMarkerClickCallback);
        map.off('mouseenter', routeAlert, onMouseEnter);
        map.off('mouseleave', routeAlert, onMouseLeave);
        map.off('click', routeAlert, onMarkerClickCallback);

        if (map.getLayer(routeAlert)) {
          map.removeLayer(routeAlert);
        }
        if (map.getLayer(source)) {
          map.removeLayer(source);
        }
        if (map.getLayer(trackedLabel)) {
          map.removeLayer(trackedLabel);
        }
        if (map.getSource(source)) {
          map.removeSource(source);
        }
      });
    };
  }, [
    onMarkerClickCallback,
    onMapClickCallback,
    iconScale,
    id,
    selected,
    titleField,
    theme.palette.common.white,
    theme.palette.error.main,
  ]);

  useEffect(() => {
    const opacity = hideSelectedPosition ? 0 : 1;
    if (map.getLayer(selected)) map.setPaintProperty(selected, 'icon-opacity', opacity);
    if (map.getLayer(`tracked-label-${selected}`)) {
      map.setPaintProperty(`tracked-label-${selected}`, 'icon-opacity', opacity);
      map.setPaintProperty(`tracked-label-${selected}`, 'text-opacity', opacity);
    }
  }, [hideSelectedPosition, selected]);

  useEffect(() => {
    [id, selected].forEach((source) => {
      map.getSource(source)?.setData({
        type: 'FeatureCollection',
        features: positions
          .filter((it) => devices.hasOwnProperty(it.deviceId))
          .filter((it) =>
            source === id ? it.deviceId !== selectedDeviceId : it.deviceId === selectedDeviceId,
          )
          .map((position) => ({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: toMapCoordinates(position.longitude, position.latitude),
            },
            properties: createFeature(devices, position),
          })),
      });
    });
  }, [onMarkerClick, devices, positions, createFeature, id, selected, selectedDeviceId]);

  return null;
};

export default MapPositions;
