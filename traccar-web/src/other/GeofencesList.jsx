import { Fragment, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Tooltip,
} from '@mui/material';

import { geofencesActions } from '../store';
import CollectionActions from '../settings/components/CollectionActions';
import { useCatchCallback } from '../reactHelper';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { geofenceColor, geofencePalette } from '../map/core/geofenceColors';
import { useTranslation } from '../common/components/LocalizationProvider';

const useStyles = makeStyles()(() => ({
  list: {
    flexGrow: 1,
    overflow: 'auto',
  },
}));

const GeofencesList = ({
  selectedGeofenceId,
  onGeofenceSelected,
  mergeMode,
  mergeIds,
  onMergeSelectionChange,
}) => {
  const { classes } = useStyles();
  const dispatch = useDispatch();
  const t = useTranslation();
  const [colorItem, setColorItem] = useState(null);
  const [draftColor, setDraftColor] = useState(geofencePalette[0]);
  const [savingColor, setSavingColor] = useState(false);

  const items = useSelector((state) => state.geofences.items);

  const refreshGeofences = useCatchCallback(async () => {
    const response = await fetchOrThrow('api/geofences');
    dispatch(geofencesActions.refresh(await response.json()));
  }, [dispatch]);

  const openColor = (item) => {
    const color = geofenceColor(item);
    setDraftColor(/^#[0-9a-fA-F]{6}$/.test(color) ? color : geofencePalette[0]);
    setColorItem(item);
  };

  const saveColor = useCatchCallback(async () => {
    setSavingColor(true);
    try {
      const response = await fetchOrThrow(`/api/geofences/${colorItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...colorItem,
          attributes: { ...colorItem.attributes, color: draftColor },
        }),
      });
      dispatch(geofencesActions.update([await response.json()]));
      setColorItem(null);
    } finally {
      setSavingColor(false);
    }
  }, [colorItem, draftColor, dispatch]);

  return (
    <>
      <List className={classes.list}>
        {Object.values(items).map((item, index, list) => (
          <Fragment key={item.id}>
            <ListItemButton
              selected={selectedGeofenceId === item.id}
              onClick={() => {
                if (!mergeMode) {
                  onGeofenceSelected(item.id);
                } else if (
                  item.area.startsWith('LINESTRING') ||
                  item.area.startsWith('MULTILINESTRING')
                ) {
                  onMergeSelectionChange(item.id);
                }
              }}
            >
              {mergeMode && (
                <Checkbox
                  edge="start"
                  checked={mergeIds.includes(item.id)}
                  disabled={
                    !item.area.startsWith('LINESTRING') && !item.area.startsWith('MULTILINESTRING')
                  }
                  tabIndex={-1}
                  disableRipple
                  aria-label={`Select ${item.name} for merge`}
                />
              )}
              <ListItemText primary={item.name} />
              {!mergeMode && (
                <>
                  <Tooltip title={`Change color for ${item.name}`}>
                    <IconButton
                      size="small"
                      aria-label={`Change color for ${item.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        openColor(item);
                      }}
                    >
                      <Box
                        sx={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          bgcolor: geofenceColor(item),
                          border: '2px solid white',
                          boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.35)',
                        }}
                      />
                    </IconButton>
                  </Tooltip>
                  <CollectionActions
                    itemId={item.id}
                    editPath="/settings/geofence"
                    endpoint="geofences"
                    onReload={refreshGeofences}
                  />
                </>
              )}
            </ListItemButton>
            {index < list.length - 1 ? <Divider /> : null}
          </Fragment>
        ))}
      </List>
      <Dialog open={Boolean(colorItem)} onClose={() => !savingColor && setColorItem(null)}>
        <DialogTitle>Route color: {colorItem?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1, minWidth: { sm: 300 } }}>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              {geofencePalette.map((color) => (
                <IconButton
                  key={color}
                  size="small"
                  aria-label={`Choose ${color}`}
                  aria-pressed={draftColor.toLowerCase() === color.toLowerCase()}
                  onClick={() => setDraftColor(color)}
                  sx={{
                    border: draftColor.toLowerCase() === color.toLowerCase() ? '2px solid' : 0,
                  }}
                >
                  <Box sx={{ width: 24, height: 24, borderRadius: '50%', bgcolor: color }} />
                </IconButton>
              ))}
            </Stack>
            <TextField
              label="Custom color"
              type="color"
              value={draftColor}
              onChange={(event) => setDraftColor(event.target.value)}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setColorItem(null)} disabled={savingColor}>
            {t('sharedCancel')}
          </Button>
          <Button variant="contained" onClick={saveColor} disabled={savingColor}>
            {t('sharedSave')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default GeofencesList;
