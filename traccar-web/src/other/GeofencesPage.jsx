import { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  TextField,
  Typography,
  IconButton,
  Toolbar,
  Paper,
  Snackbar,
  Stack,
} from '@mui/material';
import Tooltip from '@mui/material/Tooltip';
import { makeStyles } from 'tss-react/mui';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded';
import MergeTypeRoundedIcon from '@mui/icons-material/MergeTypeRounded';
import { useNavigate } from 'react-router-dom';
import MapView from '../map/core/MapView';
import MapGeofence from '../map/MapGeofence';
import MapCurrentLocation from '../map/MapCurrentLocation';
import MapGeofenceEdit from '../map/draw/MapGeofenceEdit';
import GeofencesList from './GeofencesList';
import { useTranslation } from '../common/components/LocalizationProvider';
import MapGeocoder from '../map/control/MapGeocoder';
import { messagesActions, geofencesActions } from '../store';
import MapScale from '../map/MapScale';
import BackIcon from '../common/components/BackIcon';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { wgs84GeometryToArea } from '../map/core/mapUtil';

const useStyles = makeStyles()((theme) => ({
  root: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
  },
  content: {
    flexGrow: 1,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'row',
    [theme.breakpoints.down('sm')]: {
      flexDirection: 'column-reverse',
    },
  },
  drawer: {
    display: 'flex',
    flexDirection: 'column',
    [theme.breakpoints.up('sm')]: {
      width: theme.dimensions.drawerWidthDesktop,
    },
    [theme.breakpoints.down('sm')]: {
      height: theme.dimensions.drawerHeightPhone,
    },
  },
  mapContainer: {
    flexGrow: 1,
    position: 'relative',
  },
  drawingActions: {
    position: 'absolute',
    zIndex: 2,
    top: 10,
    left: 50,
    padding: 4,
    borderRadius: 10,
  },
  title: {
    flexGrow: 1,
  },
  fileInput: {
    display: 'none',
  },
}));

const GeofencesPage = () => {
  const { classes } = useStyles();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useTranslation();

  const [selectedGeofenceId, setSelectedGeofenceId] = useState();
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeIds, setMergeIds] = useState([]);
  const [mergeName, setMergeName] = useState('Y9');
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [merging, setMerging] = useState(false);
  const geofences = useSelector((state) => state.geofences.items);
  const selectedGeofence = geofences[selectedGeofenceId];
  const canAppendRoute =
    selectedGeofence &&
    (selectedGeofence.area.startsWith('LINESTRING') ||
      selectedGeofence.area.startsWith('MULTILINESTRING'));
  const drawingActionsRef = useRef(null);
  const [segmentAdded, setSegmentAdded] = useState(false);
  const [routeSegmentRequest, setRouteSegmentRequest] = useState(null);
  const [drawingHistory, setDrawingHistory] = useState({
    active: false,
    canUndo: false,
    canRedo: false,
  });

  const toggleMergeSelection = (id) => {
    setMergeIds((ids) =>
      ids.includes(id) ? ids.filter((selectedId) => selectedId !== id) : [...ids, id],
    );
  };

  const mergeGeofences = async () => {
    setMerging(true);
    try {
      const response = await fetchOrThrow('/api/geofences/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: mergeIds, name: mergeName.trim() }),
      });
      const merged = await response.json();
      const geofencesResponse = await fetchOrThrow('/api/geofences');
      dispatch(geofencesActions.refresh(await geofencesResponse.json()));
      setSelectedGeofenceId(merged.id);
      setMergeMode(false);
      setMergeIds([]);
      setMergeDialogOpen(false);
      dispatch(messagesActions.push(`${merged.name} geofence merged`));
    } catch (error) {
      dispatch(messagesActions.push(error.message));
    } finally {
      setMerging(false);
    }
  };

  const handleFile = (event) => {
    const files = Array.from(event.target.files);
    const [file] = files;
    const reader = new FileReader();
    reader.onload = async () => {
      const xml = new DOMParser().parseFromString(reader.result, 'text/xml');
      const segment = xml.getElementsByTagName('trkseg')[0];
      const coordinates = Array.from(segment.getElementsByTagName('trkpt'))
        .map((point) => [Number(point.getAttribute('lon')), Number(point.getAttribute('lat'))])
        .filter(([longitude, latitude]) => Number.isFinite(longitude) && Number.isFinite(latitude));
      const area = wgs84GeometryToArea({ type: 'LineString', coordinates });
      const newItem = { name: t('sharedGeofence'), area };
      try {
        const response = await fetchOrThrow('api/geofences', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newItem),
        });
        const item = await response.json();
        navigate(`/settings/geofence/${item.id}`);
      } catch (error) {
        dispatch(messagesActions.push(error.message));
      }
    };
    reader.onerror = (event) => {
      dispatch(messagesActions.push(event.target.error));
    };
    reader.readAsText(file);
  };

  return (
    <div className={classes.root}>
      <div className={classes.content}>
        <Paper square className={classes.drawer}>
          <Toolbar>
            <IconButton edge="start" sx={{ mr: 2 }} onClick={() => navigate(-1)}>
              <BackIcon />
            </IconButton>
            <Typography variant="h6" className={classes.title}>
              {t('sharedGeofences')}
            </Typography>
            <Tooltip title={mergeMode ? 'Cancel merge selection' : 'Merge route geofences'}>
              <IconButton
                size="small"
                color={mergeMode ? 'primary' : 'default'}
                aria-label={mergeMode ? 'Cancel merge selection' : 'Merge route geofences'}
                onClick={() => {
                  setMergeMode(!mergeMode);
                  setMergeIds([]);
                }}
              >
                <MergeTypeRoundedIcon />
              </IconButton>
            </Tooltip>
            <label htmlFor="upload-gpx">
              <input
                accept=".gpx"
                id="upload-gpx"
                type="file"
                className={classes.fileInput}
                onChange={handleFile}
              />
              <IconButton edge="end" component="span" onClick={() => {}}>
                <Tooltip title={t('sharedUpload')}>
                  <UploadFileIcon />
                </Tooltip>
              </IconButton>
            </label>
          </Toolbar>
          <Divider />
          {mergeMode && (
            <Button
              variant="contained"
              sx={{ m: 1 }}
              disabled={mergeIds.length < 2}
              onClick={() => setMergeDialogOpen(true)}
            >
              Merge {mergeIds.length} into one
            </Button>
          )}
          <GeofencesList
            selectedGeofenceId={selectedGeofenceId}
            onGeofenceSelected={setSelectedGeofenceId}
            mergeMode={mergeMode}
            mergeIds={mergeIds}
            onMergeSelectionChange={toggleMergeSelection}
          />
        </Paper>
        <div className={classes.mapContainer}>
          <MapView>
            <MapGeofence showHidden />
            <MapGeofenceEdit
              selectedGeofenceId={selectedGeofenceId}
              drawingActionsRef={drawingActionsRef}
              onDrawingHistoryChange={setDrawingHistory}
              onRouteSegmentAdded={() => setSegmentAdded(true)}
              routeSegmentRequest={routeSegmentRequest}
            />
          </MapView>
          {canAppendRoute && !drawingHistory.active && (
            <Paper className={classes.drawingActions} elevation={3}>
              <Tooltip title="Draw an additional independent line for this route" describeChild>
                <Button
                  size="small"
                  startIcon={<AltRouteRoundedIcon />}
                  onClick={() =>
                    setRouteSegmentRequest({
                      geofenceId: selectedGeofenceId,
                      requestId: Date.now(),
                    })
                  }
                >
                  Add route branch
                </Button>
              </Tooltip>
            </Paper>
          )}
          {drawingHistory.active && (
            <Paper className={classes.drawingActions} elevation={3}>
              <Stack direction="row" spacing={0.25}>
                <Tooltip title={t('sharedUndo') || 'Undo last point (Ctrl+Z)'}>
                  <span>
                    <IconButton
                      size="small"
                      disabled={!drawingHistory.canUndo}
                      onClick={() => drawingActionsRef.current?.undo()}
                      aria-label={t('sharedUndo') || 'Undo last point'}
                    >
                      <UndoRoundedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title={t('sharedRedo') || 'Redo point (Ctrl+Shift+Z)'}>
                  <span>
                    <IconButton
                      size="small"
                      disabled={!drawingHistory.canRedo}
                      onClick={() => drawingActionsRef.current?.redo()}
                      aria-label={t('sharedRedo') || 'Redo point'}
                    >
                      <RedoRoundedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Divider orientation="vertical" flexItem />
                <Tooltip title={t('sharedCancelDrawing') || 'Cancel drawing (Esc)'}>
                  <IconButton
                    size="small"
                    onClick={() => drawingActionsRef.current?.cancel()}
                    aria-label={t('sharedCancelDrawing') || 'Cancel drawing'}
                  >
                    <CloseRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Paper>
          )}
          <MapScale />
          <MapCurrentLocation />
          <MapGeocoder />
          <Snackbar
            open={segmentAdded}
            autoHideDuration={4000}
            onClose={() => setSegmentAdded(false)}
            message="Route branch added successfully"
          />
        </div>
      </div>
      <Dialog open={mergeDialogOpen} onClose={() => !merging && setMergeDialogOpen(false)}>
        <DialogTitle>Merge geofences</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1, minWidth: { sm: 360 } }}>
            <TextField
              autoFocus
              label="Merged geofence name"
              value={mergeName}
              onChange={(event) => setMergeName(event.target.value)}
              disabled={merging}
              fullWidth
            />
            <Typography variant="body2" color="text.secondary">
              {mergeIds.length} selected route geofences will become one. Their separate lines and
              device assignments will be kept. The old entries will be removed.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMergeDialogOpen(false)} disabled={merging}>
            {t('sharedCancel')}
          </Button>
          <Button
            variant="contained"
            onClick={mergeGeofences}
            disabled={merging || mergeName.trim().length === 0}
          >
            {merging ? 'Merging…' : 'Merge geofences'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

export default GeofencesPage;
