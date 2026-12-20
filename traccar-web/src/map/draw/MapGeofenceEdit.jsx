import '@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css';
import * as maplibregl from 'maplibre-gl';
import MapboxDraw from '@mapbox/mapbox-gl-draw';
import { useEffect, useMemo, useRef } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '@mui/material/styles';
import { map } from '../core/MapView';
import { geofenceToFeature, geometryToArea } from '../core/mapUtil';
import { messagesActions, geofencesActions } from '../../store';
import { useCatchCallback } from '../../reactHelper';
import drawTheme from './theme';
import { useTranslation } from '../../common/components/LocalizationProvider';
import fetchOrThrow from '../../common/util/fetchOrThrow';
import { GEOFENCE_AREA_SAFE_LENGTH } from '../core/geofenceGeometry';

MapboxDraw.constants.classes.CONTROL_BASE = 'maplibregl-ctrl';
MapboxDraw.constants.classes.CONTROL_PREFIX = 'maplibregl-ctrl-';
MapboxDraw.constants.classes.CONTROL_GROUP = 'maplibregl-ctrl-group';

const createLineHistory = (onCancel) => {
  let activeDrawing = null;
  let listener = () => {};

  const getStatus = () => ({
    active: Boolean(activeDrawing),
    canUndo: Boolean(activeDrawing?.state.currentVertexPosition),
    canRedo: Boolean(activeDrawing?.redoCoordinates.length),
  });

  const notify = () => listener(getStatus());

  const history = {
    isActive: () => Boolean(activeDrawing),
    subscribe: (newListener) => {
      listener = newListener;
      notify();
      return () => {
        listener = () => {};
      };
    },
    start: (context, state) => {
      activeDrawing = {
        context,
        state,
        redoCoordinates: [],
      };
      notify();
    },
    recordPoint: (state) => {
      if (activeDrawing?.state === state) {
        activeDrawing.redoCoordinates = [];
        notify();
      }
    },
    stop: (state) => {
      if (activeDrawing?.state === state) {
        activeDrawing = null;
        notify();
      }
    },
    abandon: () => {
      onCancel();
    },
    undo: () => {
      if (!activeDrawing || activeDrawing.state.currentVertexPosition < 1) {
        return;
      }
      const { state } = activeDrawing;
      const coordinateIndex = state.currentVertexPosition - 1;
      activeDrawing.redoCoordinates.push(state.line.getCoordinate(coordinateIndex));
      state.line.removeCoordinate(String(coordinateIndex));
      state.currentVertexPosition = coordinateIndex;
      notify();
    },
    redo: () => {
      if (!activeDrawing?.redoCoordinates.length) {
        return;
      }
      const { state } = activeDrawing;
      const coordinate = activeDrawing.redoCoordinates.pop();
      state.line.addCoordinate(String(state.currentVertexPosition), ...coordinate);
      state.currentVertexPosition += 1;
      notify();
    },
    cancel: () => {
      if (!activeDrawing) {
        return;
      }
      const { context, state } = activeDrawing;
      onCancel();
      context.deleteFeature([state.line.id], { silent: true });
      context.changeMode('simple_select');
    },
  };

  return history;
};

const createLineMode = (baseMode, history) => {
  const addPoint = (context, state, event) => {
    const result = baseMode.onClick.call(context, state, event);
    history.recordPoint(state);
    return result;
  };

  return {
    ...baseMode,
    onSetup(options) {
      const state = baseMode.onSetup.call(this, options);
      history.start(this, state);
      return state;
    },
    onClick(state, event) {
      return addPoint(this, state, event);
    },
    onTap(state, event) {
      return addPoint(this, state, event);
    },
    onKeyUp(state, event) {
      const modifierPressed = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifierPressed && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          history.redo();
        } else {
          history.undo();
        }
        return;
      }
      if (modifierPressed && key === 'y') {
        event.preventDefault();
        history.redo();
        return;
      }
      if (key === 'escape') {
        history.abandon();
      }
      baseMode.onKeyUp.call(this, state, event);
    },
    onTrash(state) {
      history.abandon();
      baseMode.onTrash.call(this, state);
    },
    onStop(state) {
      if (state.currentVertexPosition < 2) {
        history.abandon();
      }
      try {
        baseMode.onStop.call(this, state);
      } finally {
        history.stop(state);
      }
    },
  };
};

const flattenCoordinates = (coordinates) =>
  typeof coordinates[0] === 'number'
    ? [coordinates]
    : coordinates.flatMap((item) => flattenCoordinates(item));

const MapGeofenceEdit = ({
  selectedGeofenceId,
  drawingActionsRef,
  onDrawingHistoryChange,
  onRouteSegmentAdded,
  routeSegmentRequest,
}) => {
  const theme = useTheme();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useTranslation();

  const appendTargetIdRef = useRef(null);
  const lineHistory = useMemo(
    () =>
      createLineHistory(() => {
        appendTargetIdRef.current = null;
      }),
    [],
  );

  const draw = useMemo(
    () =>
      new MapboxDraw({
        displayControlsDefault: false,
        controls: {
          polygon: true,
          line_string: true,
          trash: true,
        },
        userProperties: true,
        modes: {
          ...MapboxDraw.modes,
          draw_line_string: createLineMode(MapboxDraw.modes.draw_line_string, lineHistory),
        },
        styles: drawTheme,
      }),
    [lineHistory],
  );

  const geofences = useSelector((state) => state.geofences.items);

  useEffect(() => {
    drawingActionsRef.current = {
      undo: lineHistory.undo,
      redo: lineHistory.redo,
      cancel: () => {
        appendTargetIdRef.current = null;
        lineHistory.cancel();
      },
    };
    const unsubscribe = lineHistory.subscribe(onDrawingHistoryChange);
    return () => {
      drawingActionsRef.current = null;
      unsubscribe();
    };
  }, [drawingActionsRef, draw, lineHistory, onDrawingHistoryChange]);

  const refreshGeofences = useCatchCallback(async () => {
    const response = await fetchOrThrow('/api/geofences');
    dispatch(geofencesActions.refresh(await response.json()));
  }, [dispatch]);

  useEffect(() => {
    refreshGeofences();

    map.addControl(draw, theme.direction === 'rtl' ? 'top-right' : 'top-left');
    return () => map.removeControl(draw);
  }, [refreshGeofences, draw, theme.direction]);

  useEffect(() => {
    if (routeSegmentRequest?.geofenceId) {
      appendTargetIdRef.current = routeSegmentRequest.geofenceId;
      const lineButton = map.getContainer().querySelector('.mapbox-gl-draw_line');
      if (lineButton) {
        lineButton.click();
      } else {
        draw.changeMode('draw_line_string');
      }
    }
  }, [draw, routeSegmentRequest]);

  useEffect(() => {
    const listener = async (event) => {
      const feature = event.features[0];
      const appendTargetId = appendTargetIdRef.current;
      appendTargetIdRef.current = null;
      draw.delete(feature.id);
      try {
        if (appendTargetId) {
          const item = geofences[appendTargetId];
          if (!item) {
            throw new Error('The selected route is no longer available');
          }
          const existingGeometry = geofenceToFeature(theme, item).geometry;
          const segments =
            existingGeometry.type === 'MultiLineString'
              ? existingGeometry.coordinates
              : [existingGeometry.coordinates];
          const area = geometryToArea({
            type: 'MultiLineString',
            coordinates: [...segments, feature.geometry.coordinates],
          });
          if (area.length > GEOFENCE_AREA_SAFE_LENGTH) {
            throw new Error(
              'This route has reached the maximum total size. Please split it into another geofence.',
            );
          }
          await fetchOrThrow(`/api/geofences/${appendTargetId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...item, area }),
          });
          await refreshGeofences();
          onRouteSegmentAdded?.(item.name);
        } else {
          const newItem = { name: t('sharedGeofence'), area: geometryToArea(feature.geometry) };
          const response = await fetchOrThrow('/api/geofences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newItem),
          });
          const item = await response.json();
          navigate(`/settings/geofence/${item.id}`);
        }
      } catch (error) {
        dispatch(messagesActions.push(error.message));
      }
    };

    map.on('draw.create', listener);
    return () => map.off('draw.create', listener);
  }, [dispatch, draw, geofences, navigate, onRouteSegmentAdded, refreshGeofences, t, theme]);

  useEffect(() => {
    const listener = async (event) => {
      const feature = event.features[0];
      try {
        await fetchOrThrow(`/api/geofences/${feature.id}`, { method: 'DELETE' });
        refreshGeofences();
      } catch (error) {
        dispatch(messagesActions.push(error.message));
      }
    };

    map.on('draw.delete', listener);
    return () => map.off('draw.delete', listener);
  }, [dispatch, refreshGeofences]);

  useEffect(() => {
    const listener = async (event) => {
      const feature = event.features[0];
      const item = Object.values(geofences).find((i) => i.id === feature.id);
      if (item) {
        const area = geometryToArea(feature.geometry);
        try {
          if (area.length > GEOFENCE_AREA_SAFE_LENGTH) {
            throw new Error(
              'This route has reached the maximum total size. Please split it into another geofence.',
            );
          }
          const updatedItem = { ...item, area };
          await fetchOrThrow(`/api/geofences/${feature.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedItem),
          });
          refreshGeofences();
        } catch (error) {
          dispatch(messagesActions.push(error.message));
        }
      }
    };

    map.on('draw.update', listener);
    return () => map.off('draw.update', listener);
  }, [dispatch, geofences, refreshGeofences]);

  useEffect(() => {
    if (!lineHistory.isActive()) {
      draw.deleteAll();
      Object.values(geofences).forEach((geofence) => {
        draw.add(geofenceToFeature(theme, geofence));
      });
    }
  }, [geofences, draw, lineHistory, theme]);

  useEffect(() => {
    if (selectedGeofenceId) {
      const feature = draw.get(selectedGeofenceId);
      if (!feature) {
        return;
      }
      const coordinates = flattenCoordinates(feature.geometry.coordinates);
      const bounds = coordinates.reduce(
        (bounds, coordinate) => bounds.extend(coordinate),
        new maplibregl.LngLatBounds(coordinates[0], coordinates[1]),
      );
      const canvas = map.getCanvas();
      map.fitBounds(bounds, { padding: Math.min(canvas.width, canvas.height) * 0.1 });
    }
  }, [selectedGeofenceId, draw, geofences]);

  return null;
};

export default MapGeofenceEdit;
