import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import PageLayout from '../common/components/PageLayout';
import { useTranslation } from '../common/components/LocalizationProvider';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { useRestriction } from '../common/util/permissions';
import {
  getNotificationAssignmentStatus,
  planNotificationChanges,
} from '../common/util/notificationAssignments';
import { useAsyncTask } from '../reactHelper';
import SettingsMenu from './components/SettingsMenu';

const statusLabels = {
  all: 'All devices',
  direct: 'Direct',
  group: 'Via group',
  none: 'Not linked',
};

const statusColors = {
  all: 'success',
  direct: 'success',
  group: 'info',
  none: 'default',
};

const NotificationAssignmentsPage = () => {
  const t = useTranslation();
  const navigate = useNavigate();
  const readonly = useRestriction('readonly');

  const [devices, setDevices] = useState([]);
  const [groups, setGroups] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [notificationId, setNotificationId] = useState('');
  const [assignments, setAssignments] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [assignmentsAvailable, setAssignmentsAvailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [groupId, setGroupId] = useState('');
  const [status, setStatus] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [pendingAction, setPendingAction] = useState(null);
  const [page, setPage] = useState(0);

  useAsyncTask(async ({ signal }) => {
    setLoading(true);
    try {
      const responses = await Promise.all([
        fetchOrThrow('/api/devices?all=true&excludeAttributes=true', { signal }),
        fetchOrThrow('/api/groups?all=true&excludeAttributes=true', { signal }),
        fetchOrThrow('/api/notifications?all=true', { signal }),
      ]);
      const [deviceItems, groupItems, notificationItems] = await Promise.all(
        responses.map((response) => response.json()),
      );
      if (signal.aborted) return;
      setDevices(deviceItems);
      setGroups(groupItems);
      setNotifications(notificationItems);
      setNotificationId(
        notificationItems.find((item) => item.type === 'outOfRoute')?.id ||
          notificationItems[0]?.id ||
          '',
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useAsyncTask(
    async ({ signal }) => {
      if (!notificationId) {
        setAssignments({});
        setLoadingAssignments(false);
        setAssignmentsAvailable(false);
        return;
      }
      setLoadingAssignments(true);
      setAssignmentsAvailable(false);
      setAssignments({});
      try {
        const response = await fetchOrThrow(`/api/notifications/${notificationId}/assignments`, {
          signal,
        });
        const items = await response.json();
        if (!signal.aborted) {
          setAssignments(Object.fromEntries(items.map((item) => [item.deviceId, item])));
          setAssignmentsAvailable(true);
        }
      } catch (failure) {
        if (!signal.aborted) setError(`Could not load notification links: ${failure.message}`);
      } finally {
        if (!signal.aborted) setLoadingAssignments(false);
      }
    },
    [notificationId],
  );

  const notification = notifications.find((item) => item.id === Number(notificationId));
  const groupNames = useMemo(
    () => Object.fromEntries(groups.map((group) => [group.id, group.name])),
    [groups],
  );
  const filteredDevices = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return devices.filter((device) => {
      const assignment = assignments[device.id];
      const assignmentStatus = getNotificationAssignmentStatus(assignment, notification);
      return (
        (!groupId || device.groupId === Number(groupId)) &&
        (status === 'all' ||
          assignmentStatus === status ||
          (status === 'noRoute' && !assignment?.geofenceAssigned)) &&
        (!query ||
          [device.name, device.uniqueId, groupNames[device.groupId]].some((value) =>
            value?.toLocaleLowerCase().includes(query),
          ))
      );
    });
  }, [assignments, devices, groupId, groupNames, notification, search, status]);
  const pageDevices = filteredDevices.slice(page * 50, page * 50 + 50);
  const pageIds = pageDevices.map((device) => device.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id)).length;
  const assignedCount = devices.filter(
    (device) => getNotificationAssignmentStatus(assignments[device.id], notification) !== 'none',
  ).length;
  const missingRouteCount = devices.filter(
    (device) => !assignments[device.id]?.geofenceAssigned,
  ).length;
  const pendingPlan = pendingAction
    ? planNotificationChanges(selectedIds, assignments, notification, pendingAction)
    : null;

  const selectPage = () => {
    setSelectedIds((current) =>
      allPageSelected
        ? current.filter((id) => !pageIds.includes(id))
        : [...new Set([...current, ...pageIds])],
    );
  };

  const saveChanges = async () => {
    if (!pendingPlan?.changes.length) return;
    setSaving(true);
    setError('');
    setProgress(0);
    try {
      const method = pendingAction === 'assign' ? 'POST' : 'DELETE';
      for (let offset = 0; offset < pendingPlan.changes.length; offset += 50) {
        await fetchOrThrow('/api/permissions/bulk', {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pendingPlan.changes.slice(offset, offset + 50)),
        });
        setProgress(Math.min(offset + 50, pendingPlan.changes.length));
      }
      setSuccess(`${pendingPlan.changes.length} device links updated.`);
      setSelectedIds([]);
      setPendingAction(null);
      setPage(0);
    } catch (failure) {
      setError(
        `Bulk update stopped: ${failure.message}. The list has been refreshed; review any partial changes.`,
      );
    } finally {
      try {
        const response = await fetchOrThrow(`/api/notifications/${notificationId}/assignments`);
        const items = await response.json();
        setAssignments(Object.fromEntries(items.map((item) => [item.deviceId, item])));
      } catch (failure) {
        setAssignmentsAvailable(false);
        setError(`Could not refresh assignments: ${failure.message}`);
      }
      setSaving(false);
    }
  };

  return (
    <PageLayout
      menu={<SettingsMenu />}
      breadcrumbs={['settingsTitle', 'settingsNotificationAssignments']}
    >
      <Box sx={{ width: '100%', maxWidth: 1280, mx: 'auto', p: { xs: 2, md: 3 } }}>
        <Stack spacing={1} sx={{ mb: 3 }}>
          <Typography variant="h2" component="h1">
            Bulk notification assignments
          </Typography>
          <Typography color="text.secondary">
            Check device coverage and apply a notification to selected vehicles in one place.
          </Typography>
        </Stack>

        <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 3 }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              select
              label="Notification"
              value={notificationId}
              onChange={(event) => {
                setNotificationId(event.target.value);
                setSelectedIds([]);
                setStatus('all');
                setPage(0);
              }}
              sx={{ minWidth: 260, flex: 1 }}
              disabled={loading || saving}
            >
              {notifications.map((item) => (
                <MenuItem key={item.id} value={item.id}>
                  {item.description} ·{' '}
                  {t(`event${item.type[0].toUpperCase()}${item.type.slice(1)}`) || item.type}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Search vehicles"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 220, flex: 1 }}
            />
            <TextField
              select
              label="Group"
              value={groupId}
              onChange={(event) => {
                setGroupId(event.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="">All groups</MenuItem>
              {groups.map((group) => (
                <MenuItem key={group.id} value={group.id}>
                  {group.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Coverage"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 170 }}
            >
              <MenuItem value="all">All statuses</MenuItem>
              <MenuItem value="direct">Direct</MenuItem>
              <MenuItem value="group">Via group</MenuItem>
              <MenuItem value="none">Not linked</MenuItem>
              {notification?.type === 'outOfRoute' && (
                <MenuItem value="noRoute">No route geofence</MenuItem>
              )}
            </TextField>
          </Stack>
        </Paper>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}
        {success && (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess('')}>
            {success}
          </Alert>
        )}
        {notification?.always && (
          <Alert severity="info" sx={{ mb: 2 }}>
            This notification is set to All Devices. Change that setting before editing individual
            links.
          </Alert>
        )}
        {notification?.type === 'outOfRoute' && missingRouteCount > 0 && !loadingAssignments && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {missingRouteCount} devices have no assigned geofence. They cannot produce an
            out-of-route alert until a route geofence is assigned.
          </Alert>
        )}

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ mb: 2, alignItems: 'center' }}
        >
          <Typography sx={{ flex: 1 }}>
            {assignedCount} of {devices.length} devices covered · {selectedIds.length} selected
          </Typography>
          <Button
            onClick={() => setSelectedIds(filteredDevices.map((device) => device.id))}
            disabled={!filteredDevices.length || saving || !assignmentsAvailable}
          >
            Select all filtered ({filteredDevices.length})
          </Button>
          <Button onClick={() => setSelectedIds([])} disabled={!selectedIds.length || saving}>
            Clear
          </Button>
          <Button
            variant="contained"
            onClick={() => setPendingAction('assign')}
            disabled={
              !selectedIds.length ||
              readonly ||
              notification?.always ||
              saving ||
              !assignmentsAvailable
            }
          >
            Assign selected
          </Button>
          <Button
            variant="outlined"
            color="error"
            onClick={() => setPendingAction('remove')}
            disabled={
              !selectedIds.length ||
              readonly ||
              notification?.always ||
              saving ||
              !assignmentsAvailable
            }
          >
            Remove direct links
          </Button>
        </Stack>

        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          {loading || loadingAssignments ? (
            <Stack spacing={1} alignItems="center" sx={{ py: 8 }}>
              <CircularProgress />
              <Typography>Checking notification links…</Typography>
            </Stack>
          ) : !notifications.length ? (
            <Alert severity="info">
              Create a notification first, then return here to assign devices.
            </Alert>
          ) : !assignmentsAvailable ? (
            <Alert severity="error">
              Notification links could not be loaded. Reload this page to try again.
            </Alert>
          ) : !filteredDevices.length ? (
            <Box sx={{ p: 5, textAlign: 'center' }}>
              <Typography>No devices match the current filters.</Typography>
            </Box>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table sx={{ minWidth: 760 }}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={allPageSelected}
                        indeterminate={selectedOnPage > 0 && !allPageSelected}
                        onChange={selectPage}
                        inputProps={{ 'aria-label': 'Select page' }}
                      />
                    </TableCell>
                    <TableCell>Vehicle</TableCell>
                    <TableCell>Group</TableCell>
                    <TableCell>Notification link</TableCell>
                    {notification?.type === 'outOfRoute' && <TableCell>Route geofence</TableCell>}
                    <TableCell align="right">Details</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pageDevices.map((device) => {
                    const assignment = assignments[device.id];
                    const assignmentStatus = getNotificationAssignmentStatus(
                      assignment,
                      notification,
                    );
                    return (
                      <TableRow key={device.id} hover>
                        <TableCell padding="checkbox">
                          <Checkbox
                            checked={selectedIds.includes(device.id)}
                            onChange={() =>
                              setSelectedIds((current) =>
                                current.includes(device.id)
                                  ? current.filter((id) => id !== device.id)
                                  : [...current, device.id],
                              )
                            }
                            inputProps={{ 'aria-label': `Select ${device.name}` }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography fontWeight={650}>{device.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {device.uniqueId}
                          </Typography>
                        </TableCell>
                        <TableCell>{groupNames[device.groupId] || '—'}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            color={statusColors[assignmentStatus]}
                            label={statusLabels[assignmentStatus]}
                          />
                        </TableCell>
                        {notification?.type === 'outOfRoute' && (
                          <TableCell>
                            <Chip
                              size="small"
                              variant="outlined"
                              color={assignment?.geofenceAssigned ? 'success' : 'warning'}
                              label={assignment?.geofenceAssigned ? 'Assigned' : 'Missing'}
                            />
                          </TableCell>
                        )}
                        <TableCell align="right">
                          <Button
                            size="small"
                            onClick={() => navigate(`/settings/device/${device.id}/connections`)}
                          >
                            Connections
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <TablePagination
                component="div"
                count={filteredDevices.length}
                page={page}
                onPageChange={(_, nextPage) => setPage(nextPage)}
                rowsPerPage={50}
                rowsPerPageOptions={[50]}
              />
            </Box>
          )}
        </Paper>
      </Box>

      <Dialog open={Boolean(pendingAction)} onClose={() => !saving && setPendingAction(null)}>
        <DialogTitle>
          {pendingAction === 'assign' ? 'Assign notification' : 'Remove direct links'}
        </DialogTitle>
        <DialogContent>
          <Typography>
            {pendingPlan?.changes.length || 0} device links will be
            {pendingAction === 'assign' ? ' added' : ' removed'}.
            {pendingPlan?.skipped
              ? ` ${pendingPlan.skipped} selected devices will be skipped.`
              : ''}
          </Typography>
          {pendingAction === 'remove' && (
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              Devices linked through a group will remain covered after a direct link is removed.
            </Typography>
          )}
          {saving && (
            <Typography sx={{ mt: 2 }}>
              Updated {progress} of {pendingPlan?.changes.length}…
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingAction(null)} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color={pendingAction === 'remove' ? 'error' : 'primary'}
            onClick={saveChanges}
            disabled={saving || !pendingPlan?.changes.length}
          >
            Confirm
          </Button>
        </DialogActions>
      </Dialog>
    </PageLayout>
  );
};

export default NotificationAssignmentsPage;
