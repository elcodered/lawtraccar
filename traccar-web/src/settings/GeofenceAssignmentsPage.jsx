import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  InputAdornment,
  Paper,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import RouteRoundedIcon from '@mui/icons-material/RouteRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import WrongLocationRoundedIcon from '@mui/icons-material/WrongLocationRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import PageLayout from '../common/components/PageLayout';
import { useTranslation } from '../common/components/LocalizationProvider';
import fetchOrThrow from '../common/util/fetchOrThrow';
import {
  emptyGeofenceAssignment,
  getGeofenceCompliance,
  loadGeofenceAssignments,
} from '../common/util/geofenceAssignments';
import { useAsyncTask, useCatch } from '../reactHelper';
import { useDeviceReadonly } from '../common/util/permissions';
import SettingsMenu from './components/SettingsMenu';
import useActiveRouteAuthorizations from '../main/useActiveRouteAuthorizations';

const SummaryCard = ({ icon, label, value, tone = 'primary' }) => (
  <Paper
    variant="outlined"
    sx={{
      height: '100%',
      p: 2.25,
      borderRadius: 3,
      background: 'background.paper',
    }}
  >
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <Box
        sx={{
          display: 'grid',
          placeItems: 'center',
          width: 42,
          height: 42,
          borderRadius: 2.25,
          color: `${tone}.main`,
          bgcolor: (theme) =>
            theme.palette.mode === 'dark'
              ? `color-mix(in srgb, ${theme.palette[tone].main} 15%, transparent)`
              : `color-mix(in srgb, ${theme.palette[tone].main} 10%, transparent)`,
        }}
      >
        {icon}
      </Box>
      <Box>
        <Typography variant="h3" component="p">
          {value}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
      </Box>
    </Stack>
  </Paper>
);

const AssignmentChips = ({ assignment, geofences }) => {
  const directItems = assignment.directIds
    .map((id) => geofences[id])
    .filter(Boolean)
    .map((geofence) => ({ ...geofence, source: 'direct' }));
  const inheritedItems = assignment.inherited
    .map(({ geofenceId, groupName }) => {
      const geofence = geofences[geofenceId];
      return geofence ? { ...geofence, source: 'group', groupName } : null;
    })
    .filter(Boolean);
  const items = [...directItems, ...inheritedItems];

  if (!items.length) {
    return (
      <Typography variant="body2" color="text.secondary">
        No geofence assigned
      </Typography>
    );
  }

  return (
    <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
      {items.map((item) =>
        item.source === 'group' ? (
          <Tooltip key={`${item.id}-${item.groupName}`} title={`Inherited from ${item.groupName}`}>
            <Chip size="small" variant="outlined" icon={<LinkRoundedIcon />} label={item.name} />
          </Tooltip>
        ) : (
          <Chip key={item.id} size="small" color="primary" label={item.name} />
        ),
      )}
    </Stack>
  );
};

const AssignmentStatus = ({ assigned }) => (
  <Chip
    size="small"
    variant={assigned ? 'filled' : 'outlined'}
    color={assigned ? 'success' : 'default'}
    icon={assigned ? <CheckCircleRoundedIcon /> : <WarningAmberRoundedIcon />}
    label={assigned ? 'Assigned' : 'Not assigned'}
    sx={{ fontWeight: 650 }}
  />
);

const ComplianceStatus = ({ position, assignment, approval }) => {
  const status = getGeofenceCompliance(position, assignment);
  const presentationStatus = status === 'outOfRoute' && approval ? 'approved' : status;
  const properties = {
    onRoute: {
      color: 'success',
      icon: <RouteRoundedIcon />,
      label: 'On route',
      variant: 'filled',
    },
    outOfRoute: {
      color: 'error',
      icon: <WrongLocationRoundedIcon />,
      label: 'Out of route',
      variant: 'filled',
    },
    approved: {
      color: 'info',
      icon: <VerifiedRoundedIcon />,
      label: `Approved off-route #${approval?.id}`,
      variant: 'filled',
    },
    unknown: {
      color: 'warning',
      icon: <WarningAmberRoundedIcon />,
      label: 'Waiting for GPS',
      variant: 'outlined',
    },
    unmonitored: {
      color: 'default',
      icon: <RouteRoundedIcon />,
      label: 'Not monitored',
      variant: 'outlined',
    },
  }[presentationStatus];

  return (
    <Chip
      size="small"
      color={properties.color}
      variant={properties.variant}
      icon={properties.icon}
      label={properties.label}
      sx={{ fontWeight: 650 }}
    />
  );
};

const GeofenceAssignmentsPage = () => {
  const t = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const mobile = useMediaQuery(theme.breakpoints.down('sm'));
  const deviceReadonly = useDeviceReadonly();
  const positions = useSelector((state) => state.session.positions);
  const activeRouteAuthorizations = useActiveRouteAuthorizations();

  const [devices, setDevices] = useState([]);
  const [groups, setGroups] = useState({});
  const [geofences, setGeofences] = useState({});
  const [assignments, setAssignments] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [managedDevice, setManagedDevice] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeviceIds, setBulkDeviceIds] = useState([]);
  const [bulkGeofence, setBulkGeofence] = useState(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkProgress, setBulkProgress] = useState(0);

  useAsyncTask(async ({ signal }) => {
    setLoading(true);
    try {
      const [devicesResponse, groupsResponse, geofencesResponse] = await Promise.all([
        fetchOrThrow('/api/devices?all=true&excludeAttributes=true', { signal }),
        fetchOrThrow('/api/groups?all=true', { signal }),
        fetchOrThrow('/api/geofences?all=true', { signal }),
      ]);
      const [deviceItems, groupItems, geofenceItems] = await Promise.all([
        devicesResponse.json(),
        groupsResponse.json(),
        geofencesResponse.json(),
      ]);

      const groupMap = Object.fromEntries(groupItems.map((group) => [group.id, group]));
      const geofenceMap = Object.fromEntries(
        geofenceItems.map((geofence) => [geofence.id, geofence]),
      );
      const assignmentMap = await loadGeofenceAssignments(
        deviceItems.map((device) => device.id),
        signal,
      );

      setDevices(deviceItems);
      setGroups(groupMap);
      setGeofences(geofenceMap);
      setAssignments(assignmentMap);
    } finally {
      setLoading(false);
    }
  }, []);

  const filteredDevices = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) {
      return devices;
    }
    return devices.filter((device) => {
      const assignment = assignments[device.id] || emptyGeofenceAssignment;
      const geofenceNames = [
        ...assignment.directIds,
        ...assignment.inherited.map((item) => item.geofenceId),
      ]
        .map((id) => geofences[id]?.name)
        .filter(Boolean);
      return [
        device.name,
        device.uniqueId,
        groups[device.groupId]?.name,
        ...geofenceNames,
        geofenceNames.length ? 'assigned' : 'not assigned',
        getGeofenceCompliance(positions[device.id], assignment)
          .replace(/([A-Z])/g, ' $1')
          .toLocaleLowerCase(),
      ].some((value) => value?.toLocaleLowerCase().includes(query));
    });
  }, [assignments, devices, geofences, groups, positions, search]);

  const assignedCount = useMemo(
    () =>
      devices.filter((device) => {
        const assignment = assignments[device.id] || emptyGeofenceAssignment;
        return assignment.directIds.length || assignment.inherited.length;
      }).length,
    [assignments, devices],
  );

  const filteredIds = filteredDevices.map((device) => device.id);
  const selectedFilteredCount = filteredIds.filter((id) => bulkDeviceIds.includes(id)).length;
  const allFilteredSelected =
    filteredIds.length > 0 && selectedFilteredCount === filteredIds.length;
  const pendingBulkIds = bulkGeofence
    ? bulkDeviceIds.filter((id) => !(assignments[id]?.directIds || []).includes(bulkGeofence.id))
    : [];

  const assignBulk = async () => {
    if (!bulkGeofence || !pendingBulkIds.length) return;
    setSaving(true);
    setBulkError('');
    setBulkProgress(0);
    try {
      for (let offset = 0; offset < pendingBulkIds.length; offset += 50) {
        const batch = pendingBulkIds.slice(offset, offset + 50);
        await fetchOrThrow('/api/permissions/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            batch.map((deviceId) => ({ deviceId, geofenceId: bulkGeofence.id })),
          ),
        });
        setBulkProgress(Math.min(offset + 50, pendingBulkIds.length));
      }
      setSaved(true);
      setBulkDeviceIds([]);
      setBulkConfirm(false);
    } catch (error) {
      setBulkError(
        `Bulk assignment stopped: ${error.message}. Review the refreshed links before retrying.`,
      );
      setBulkConfirm(false);
    } finally {
      try {
        setAssignments(await loadGeofenceAssignments(devices.map((device) => device.id)));
      } catch (error) {
        setBulkError(
          `Could not refresh assignments: ${error.message}. Reload the page before retrying.`,
        );
      }
      setSaving(false);
    }
  };

  const toggleBulkDevice = (id) => {
    setBulkDeviceIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const outOfRouteDevices = useMemo(
    () =>
      devices.filter(
        (device) =>
          getGeofenceCompliance(positions[device.id], assignments[device.id]) === 'outOfRoute' &&
          !activeRouteAuthorizations[device.id],
      ),
    [activeRouteAuthorizations, assignments, devices, positions],
  );

  const approvedOffRouteDevices = useMemo(
    () =>
      devices.filter(
        (device) =>
          getGeofenceCompliance(positions[device.id], assignments[device.id]) === 'outOfRoute' &&
          Boolean(activeRouteAuthorizations[device.id]),
      ),
    [activeRouteAuthorizations, assignments, devices, positions],
  );

  const openManager = (device) => {
    setManagedDevice(device);
    setSelectedIds(assignments[device.id]?.directIds || []);
  };

  const closeManager = () => {
    if (!saving) {
      setManagedDevice(null);
      setSelectedIds([]);
    }
  };

  const saveAssignments = useCatch(async () => {
    if (!managedDevice) {
      return;
    }
    const previousIds = assignments[managedDevice.id]?.directIds || [];
    const addedIds = selectedIds.filter((id) => !previousIds.includes(id));
    const removedIds = previousIds.filter((id) => !selectedIds.includes(id));
    const request = (method, geofenceId) =>
      fetchOrThrow('/api/permissions', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: managedDevice.id, geofenceId }),
      });

    setSaving(true);
    try {
      await Promise.all([
        ...addedIds.map((geofenceId) => request('POST', geofenceId)),
        ...removedIds.map((geofenceId) => request('DELETE', geofenceId)),
      ]);
      setAssignments((current) => ({
        ...current,
        [managedDevice.id]: {
          ...(current[managedDevice.id] || emptyGeofenceAssignment),
          directIds: selectedIds,
        },
      }));
      setSaved(true);
      closeManager();
    } finally {
      setSaving(false);
    }
  });

  const renderActions = (device) => (
    <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
      <Button
        size="small"
        variant="outlined"
        startIcon={<TuneRoundedIcon />}
        onClick={() => openManager(device)}
        disabled={deviceReadonly}
      >
        Manage
      </Button>
      <Tooltip title={t('sharedConnections')}>
        <Button
          size="small"
          variant="text"
          onClick={() => navigate(`/settings/device/${device.id}/connections`)}
          aria-label={`${t('sharedConnections')} — ${device.name}`}
        >
          {t('sharedConnections')}
        </Button>
      </Tooltip>
    </Stack>
  );

  return (
    <PageLayout
      menu={<SettingsMenu />}
      breadcrumbs={['settingsTitle', 'settingsGeofenceAssignments']}
    >
      <Box sx={{ width: '100%', maxWidth: 1280, mx: 'auto', p: { xs: 2, md: 3 } }}>
        <Stack spacing={0.75} sx={{ mb: 3 }}>
          <Typography variant="h2" component="h1">
            {t('settingsGeofenceAssignments') || 'Geofence Assignments'}
          </Typography>
          <Typography color="text.secondary">
            Verify which routes each device monitors and update direct assignments in one place.
          </Typography>
        </Stack>

        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <SummaryCard
              icon={<DirectionsCarRoundedIcon />}
              label="Total devices"
              value={devices.length}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <SummaryCard
              icon={<CheckCircleRoundedIcon />}
              label="Assigned devices"
              value={assignedCount}
              tone="success"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <SummaryCard
              icon={<WarningAmberRoundedIcon />}
              label="Unassigned devices"
              value={devices.length - assignedCount}
              tone="warning"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <SummaryCard
              icon={<RouteRoundedIcon />}
              label="Available geofences"
              value={Object.keys(geofences).length}
              tone="secondary"
            />
          </Grid>
        </Grid>

        {outOfRouteDevices.length > 0 && (
          <Alert severity="error" icon={<WrongLocationRoundedIcon />} sx={{ mb: 3 }}>
            <strong>
              {outOfRouteDevices.length}{' '}
              {outOfRouteDevices.length === 1 ? 'device is' : 'devices are'} out of route:
            </strong>{' '}
            {outOfRouteDevices.map((device) => device.name).join(', ')}
          </Alert>
        )}
        {approvedOffRouteDevices.length > 0 && (
          <Alert severity="info" icon={<VerifiedRoundedIcon />} sx={{ mb: 3 }}>
            <strong>{approvedOffRouteDevices.length} approved off-route:</strong>{' '}
            {approvedOffRouteDevices.map((device) => device.name).join(', ')}
          </Alert>
        )}

        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          <Box sx={{ p: 2 }}>
            <TextField
              fullWidth
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search devices, identifiers, groups, or geofences"
              aria-label="Search geofence assignments"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon color="action" />
                    </InputAdornment>
                  ),
                },
              }}
            />
          </Box>
          <Divider />

          {!loading && (
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={1.5}
              sx={{ p: 2, alignItems: { md: 'center' } }}
            >
              <Typography sx={{ flex: 1 }}>{bulkDeviceIds.length} devices selected</Typography>
              <Button
                onClick={() =>
                  setBulkDeviceIds((current) =>
                    allFilteredSelected
                      ? current.filter((id) => !filteredIds.includes(id))
                      : [...new Set([...current, ...filteredIds])],
                  )
                }
                disabled={!filteredIds.length || saving}
              >
                {allFilteredSelected
                  ? 'Deselect filtered'
                  : `Select all filtered (${filteredIds.length})`}
              </Button>
              <Button
                onClick={() => setBulkDeviceIds([])}
                disabled={!bulkDeviceIds.length || saving}
              >
                Clear selection
              </Button>
              <Autocomplete
                options={Object.values(geofences)}
                value={bulkGeofence}
                onChange={(_, value) => setBulkGeofence(value)}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                getOptionLabel={(option) => option.name}
                sx={{ minWidth: { md: 220 } }}
                renderInput={(params) => (
                  <TextField {...params} label="Geofence to assign" size="small" />
                )}
              />
              <Button
                variant="contained"
                disabled={deviceReadonly || saving || !bulkGeofence || !pendingBulkIds.length}
                onClick={() => setBulkConfirm(true)}
              >
                Assign selected
              </Button>
            </Stack>
          )}
          {bulkError && (
            <Alert severity="error" sx={{ mx: 2, mb: 2 }}>
              {bulkError}
            </Alert>
          )}
          {saving && bulkProgress > 0 && (
            <Typography variant="body2" sx={{ px: 2, pb: 2 }}>
              Assigned {bulkProgress} of {pendingBulkIds.length} devices…
            </Typography>
          )}
          <Divider />

          {loading ? (
            <Stack spacing={1.5} sx={{ alignItems: 'center', py: 8 }}>
              <CircularProgress size={32} />
              <Typography color="text.secondary">Checking assignments…</Typography>
            </Stack>
          ) : !filteredDevices.length ? (
            <Stack spacing={1} sx={{ alignItems: 'center', py: 8, px: 2 }}>
              <RouteRoundedIcon color="disabled" sx={{ fontSize: 40 }} />
              <Typography variant="h3">No matching devices</Typography>
              <Typography color="text.secondary" align="center">
                Try another device, identifier, group, or geofence name.
              </Typography>
            </Stack>
          ) : mobile ? (
            <Stack divider={<Divider />}>
              {filteredDevices.map((device) => {
                const assignment = assignments[device.id] || emptyGeofenceAssignment;
                const assigned = Boolean(
                  assignment.directIds.length || assignment.inherited.length,
                );
                return (
                  <Box key={device.id} sx={{ p: 2 }}>
                    <Stack spacing={1.5}>
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}
                      >
                        <Box>
                          <Checkbox
                            checked={bulkDeviceIds.includes(device.id)}
                            onChange={() => toggleBulkDevice(device.id)}
                            disabled={saving}
                            inputProps={{ 'aria-label': `Select ${device.name}` }}
                          />
                          <Typography fontWeight={700}>{device.name}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {device.uniqueId}
                            {device.groupId ? ` · ${groups[device.groupId]?.name || ''}` : ''}
                          </Typography>
                        </Box>
                        <Stack spacing={0.75} sx={{ alignItems: 'flex-end' }}>
                          <AssignmentStatus assigned={assigned} />
                          <ComplianceStatus
                            position={positions[device.id]}
                            assignment={assignment}
                            approval={activeRouteAuthorizations[device.id]}
                          />
                        </Stack>
                      </Stack>
                      <AssignmentChips assignment={assignment} geofences={geofences} />
                      {renderActions(device)}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <Box sx={{ overflowX: 'auto' }} tabIndex={0} aria-label="Geofence assignment table">
              <Table sx={{ minWidth: 1050 }}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={allFilteredSelected}
                        indeterminate={selectedFilteredCount > 0 && !allFilteredSelected}
                        onChange={() =>
                          setBulkDeviceIds((current) =>
                            allFilteredSelected
                              ? current.filter((id) => !filteredIds.includes(id))
                              : [...new Set([...current, ...filteredIds])],
                          )
                        }
                        disabled={saving}
                        inputProps={{ 'aria-label': 'Select all filtered devices' }}
                      />
                    </TableCell>
                    <TableCell>Device</TableCell>
                    <TableCell>Identifier</TableCell>
                    <TableCell>Group</TableCell>
                    <TableCell>Assigned geofences</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Route status</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredDevices.map((device) => {
                    const assignment = assignments[device.id] || emptyGeofenceAssignment;
                    const assigned = Boolean(
                      assignment.directIds.length || assignment.inherited.length,
                    );
                    return (
                      <TableRow key={device.id} hover>
                        <TableCell padding="checkbox">
                          <Checkbox
                            checked={bulkDeviceIds.includes(device.id)}
                            onChange={() => toggleBulkDevice(device.id)}
                            disabled={saving}
                            inputProps={{ 'aria-label': `Select ${device.name}` }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>
                            {device.name}
                          </Typography>
                        </TableCell>
                        <TableCell>{device.uniqueId}</TableCell>
                        <TableCell>{groups[device.groupId]?.name || '—'}</TableCell>
                        <TableCell sx={{ minWidth: 240 }}>
                          <AssignmentChips assignment={assignment} geofences={geofences} />
                        </TableCell>
                        <TableCell>
                          <AssignmentStatus assigned={assigned} />
                        </TableCell>
                        <TableCell>
                          <ComplianceStatus
                            position={positions[device.id]}
                            assignment={assignment}
                            approval={activeRouteAuthorizations[device.id]}
                          />
                        </TableCell>
                        <TableCell>{renderActions(device)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
          )}
        </Paper>
      </Box>

      <Dialog open={Boolean(managedDevice)} onClose={closeManager} fullWidth maxWidth="sm">
        <DialogTitle>Manage geofences</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            <Box>
              <Typography fontWeight={700}>{managedDevice?.name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {managedDevice?.uniqueId}
              </Typography>
            </Box>
            <Autocomplete
              multiple
              options={Object.values(geofences)}
              value={selectedIds.map((id) => geofences[id]).filter(Boolean)}
              onChange={(_, value) => setSelectedIds(value.map((item) => item.id))}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              getOptionLabel={(option) => option.name}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Direct geofence assignments"
                  placeholder={selectedIds.length ? '' : 'Select one or more geofences'}
                />
              )}
            />
            {managedDevice && assignments[managedDevice.id]?.inherited.length > 0 && (
              <Alert severity="info">
                <Stack spacing={1}>
                  <Typography variant="body2">
                    These additional geofences are inherited through a group:
                  </Typography>
                  <AssignmentChips
                    assignment={{
                      directIds: [],
                      inherited: assignments[managedDevice.id].inherited,
                    }}
                    geofences={geofences}
                  />
                </Stack>
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={closeManager} disabled={saving}>
            {t('sharedCancel')}
          </Button>
          <Button variant="contained" onClick={saveAssignments} disabled={saving}>
            {saving ? <CircularProgress size={20} color="inherit" /> : t('sharedSave')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={bulkConfirm}
        onClose={() => !saving && setBulkConfirm(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Assign geofence to selected devices?</DialogTitle>
        <DialogContent>
          <Typography>
            Add {bulkGeofence?.name} to {pendingBulkIds.length} selected devices. Existing geofence
            assignments will stay in place.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBulkConfirm(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={assignBulk} disabled={saving}>
            {saving ? <CircularProgress size={20} color="inherit" /> : 'Assign geofence'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={saved}
        onClose={() => setSaved(false)}
        autoHideDuration={3000}
        message="Geofence assignments saved"
      />
    </PageLayout>
  );
};

export default GeofenceAssignmentsPage;
