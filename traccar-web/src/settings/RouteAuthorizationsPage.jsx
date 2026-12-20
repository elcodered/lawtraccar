import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PageLayout from '../common/components/PageLayout';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { useManager } from '../common/util/permissions';
import SettingsMenu from './components/SettingsMenu';

const localDateTime = (date) => {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
};

const displayTime = (value) => new Date(value).toLocaleString();

const validatePeriod = (startValue, endValue, startNow) => {
  const now = new Date();
  const start = startNow ? now : new Date(startValue);
  const end = new Date(endValue);
  if (Number.isNaN(start.getTime())) return { field: 'start', message: 'Choose a start time.' };
  if (Number.isNaN(end.getTime())) return { field: 'end', message: 'Choose an end time.' };
  if (!startNow && start.getTime() < Math.floor(now.getTime() / 60000) * 60000) {
    return {
      field: 'start',
      message: 'That start minute has passed. Select a later time or Start now.',
    };
  }
  if (end <= start) {
    return { field: 'end', message: 'End must be later than start.' };
  }
  if (end.getTime() - start.getTime() > 48 * 60 * 60 * 1000) {
    return { field: 'end', message: 'One approval can cover at most 48 hours.' };
  }
  return null;
};

const readableError = (failure) =>
  failure.message.replace(/^java\.lang\.[\w.]+: /, '').split(/\s+at [\w.$]+\(/)[0];

const permissionStatus = (item, now) => {
  if (item.status === 'cancelled') return { label: 'Cancelled', color: 'default' };
  if (new Date(item.startTime).getTime() > now) return { label: 'Scheduled', color: 'warning' };
  if (new Date(item.endTime).getTime() <= now) return { label: 'Finished', color: 'default' };
  return { label: 'Active approval', color: 'success' };
};

const PAGE_SIZE = 100;

const RouteAuthorizationsPage = () => {
  const deviceItems = useSelector((state) => state.devices.items);
  const devices = Object.values(deviceItems).sort((a, b) => a.name.localeCompare(b.name));
  const manager = useManager();
  const [deviceId, setDeviceId] = useState('');
  const [items, setItems] = useState([]);
  const [listDeviceId, setListDeviceId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [driverName, setDriverName] = useState('');
  const [purpose, setPurpose] = useState('family');
  const [destination, setDestination] = useState('');
  const [contactMethod, setContactMethod] = useState('call');
  const [approvalNote, setApprovalNote] = useState('');
  const [startNow, setStartNow] = useState(true);
  const [startTime, setStartTime] = useState(() => localDateTime(new Date(Date.now() + 3600000)));
  const [endTime, setEndTime] = useState(() => localDateTime(new Date(Date.now() + 7200000)));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancellationReasons, setCancellationReasons] = useState({});
  const [timeError, setTimeError] = useState(null);

  const listUrl = useCallback(
    (offset) => {
      const query = new URLSearchParams({ limit: PAGE_SIZE, offset, status: statusFilter });
      if (listDeviceId) query.set('deviceId', listDeviceId);
      if (search.trim()) query.set('keyword', search.trim());
      return `api/route-authorizations?${query}`;
    },
    [listDeviceId, search, statusFilter],
  );

  const reload = useCallback(
    async (signal) => {
      if (!manager) {
        setItems([]);
        return;
      }
      setListLoading(true);
      try {
        const response = await fetchOrThrow(listUrl(0), { signal });
        const next = await response.json();
        if (!signal?.aborted) {
          setItems(next);
          setHasMore(next.length === PAGE_SIZE);
        }
      } finally {
        if (!signal?.aborted) setListLoading(false);
      }
    },
    [listUrl, manager],
  );

  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal).catch((failure) => {
      if (!controller.signal.aborted) setError(readableError(failure));
    });
    return () => controller.abort();
  }, [reload, listRefreshKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClock(Date.now());
      setListRefreshKey((key) => key + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadMore = async () => {
    setListLoading(true);
    try {
      const response = await fetchOrThrow(listUrl(items.length));
      const next = await response.json();
      setItems((previous) => [...previous, ...next]);
      setHasMore(next.length === PAGE_SIZE);
    } catch (failure) {
      setError(readableError(failure));
    } finally {
      setListLoading(false);
    }
  };

  const approve = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const periodError = validatePeriod(startTime, endTime, startNow);
    setTimeError(periodError);
    if (periodError) {
      return;
    }
    setBusy(true);
    try {
      await fetchOrThrow(`api/route-authorizations?startNow=${startNow}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: Number(deviceId),
          driverName,
          purpose,
          destination,
          contactMethod,
          approvalNote,
          startTime: startNow ? undefined : new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
        }),
      });
      setMessage('Permission recorded and approved. Tell the driver the approved time and area.');
      setDriverName('');
      setDestination('');
      setApprovalNote('');
      setListRefreshKey((key) => key + 1);
    } catch (failure) {
      setError(readableError(failure));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (item) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fetchOrThrow(`api/route-authorizations/${item.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancellationReasons[item.id] || '' }),
      });
      setMessage(`Permission #${item.id} cancelled.`);
      setCancellationReasons((previous) => ({ ...previous, [item.id]: '' }));
      setListRefreshKey((key) => key + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  if (!manager) {
    return (
      <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'Off-route permissions']}>
        <Box sx={{ p: 3 }}>
          <Alert severity="warning">Manager access required.</Alert>
        </Box>
      </PageLayout>
    );
  }

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'Off-route permissions']}>
      <Box sx={{ p: 3, width: '100%', maxWidth: 1000, mx: 'auto' }}>
        <Stack spacing={3}>
          <Box>
            <Typography variant="h5" gutterBottom>
              Off-route permissions
            </Typography>
            <Typography color="text.secondary">
              When a driver asks by phone, text, or in person, record and approve the permitted trip
              here before it starts. GPS tracking continues, and route alerts show the approval
              number.
            </Typography>
          </Box>
          {error && (
            <Alert severity="error" onClose={() => setError('')}>
              {error}
            </Alert>
          )}
          {message && (
            <Alert severity="success" onClose={() => setMessage('')}>
              {message}
            </Alert>
          )}
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Stack component="form" onSubmit={approve} spacing={2}>
              <Typography variant="h6">Record and approve driver permission</Typography>
              <TextField
                select
                label="Vehicle"
                value={deviceId}
                onChange={(event) => setDeviceId(event.target.value)}
                required
                fullWidth
              >
                {devices.map((device) => (
                  <MenuItem key={device.id} value={device.id}>
                    {device.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Driver name"
                value={driverName}
                onChange={(event) => setDriverName(event.target.value)}
                required
                inputProps={{ maxLength: 128 }}
              />
              <TextField
                select
                label="Purpose"
                value={purpose}
                onChange={(event) => setPurpose(event.target.value)}
              >
                <MenuItem value="family">Family use</MenuItem>
                <MenuItem value="commute">Home commute</MenuItem>
                <MenuItem value="other">Other</MenuItem>
              </TextField>
              <TextField
                select
                label="How the driver contacted you"
                value={contactMethod}
                onChange={(event) => setContactMethod(event.target.value)}
              >
                <MenuItem value="call">Phone call</MenuItem>
                <MenuItem value="sms">SMS or text</MenuItem>
                <MenuItem value="inPerson">In person</MenuItem>
                <MenuItem value="other">Other</MenuItem>
              </TextField>
              <TextField
                label="Destination or area"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                required
                inputProps={{ maxLength: 255 }}
                helperText="Describe where the vehicle may go; this is recorded for review."
              />
              <TextField
                label="Approval note (optional)"
                value={approvalNote}
                onChange={(event) => setApprovalNote(event.target.value)}
                inputProps={{ maxLength: 500 }}
                helperText="Record any conditions discussed with the driver."
                multiline
                minRows={2}
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={startNow}
                    onChange={(event) => {
                      setStartNow(event.target.checked);
                      setTimeError(null);
                    }}
                  />
                }
                label="Start now when I record approval"
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {startNow ? (
                  <Typography color="text.secondary" sx={{ alignSelf: 'center', width: '100%' }}>
                    Start: immediately when you click Record approval.
                  </Typography>
                ) : (
                  <TextField
                    label="Start"
                    type="datetime-local"
                    value={startTime}
                    onChange={(event) => {
                      setStartTime(event.target.value);
                      setTimeError(null);
                    }}
                    InputLabelProps={{ shrink: true }}
                    error={timeError?.field === 'start'}
                    helperText={
                      timeError?.field === 'start'
                        ? timeError.message
                        : 'Choose a future time in your local timezone.'
                    }
                    required
                    fullWidth
                  />
                )}
                <TextField
                  label="End"
                  type="datetime-local"
                  value={endTime}
                  onChange={(event) => {
                    setEndTime(event.target.value);
                    setTimeError(null);
                  }}
                  InputLabelProps={{ shrink: true }}
                  error={timeError?.field === 'end'}
                  helperText={
                    timeError?.field === 'end'
                      ? timeError.message
                      : 'End after start; maximum 48 hours per approval.'
                  }
                  required
                  fullWidth
                />
              </Stack>
              <Button type="submit" variant="contained" disabled={busy || !deviceId}>
                Record approval
              </Button>
            </Stack>
          </Paper>
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 1 }}
            >
              <Typography variant="h6">Recorded permissions</Typography>
              <Button
                size="small"
                disabled={listLoading}
                onClick={() => setListRefreshKey((key) => key + 1)}
              >
                Refresh
              </Button>
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
              <TextField
                label="Search driver, vehicle, or destination"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                fullWidth
              />
              <TextField
                select
                label="Vehicle"
                value={listDeviceId}
                onChange={(event) => setListDeviceId(event.target.value)}
                sx={{ minWidth: 190 }}
              >
                <MenuItem value="">All vehicles</MenuItem>
                {devices.map((device) => (
                  <MenuItem key={device.id} value={device.id}>
                    {device.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                sx={{ minWidth: 170 }}
              >
                <MenuItem value="all">All statuses</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="scheduled">Scheduled</MenuItem>
                <MenuItem value="finished">Finished</MenuItem>
                <MenuItem value="cancelled">Cancelled</MenuItem>
              </TextField>
            </Stack>
            {listLoading && !items.length && (
              <Typography color="text.secondary">Loading permissions…</Typography>
            )}
            {!listLoading && !items.length && (
              <Typography color="text.secondary">No matching permissions.</Typography>
            )}
            <Stack spacing={1.5} divider={<Divider />}>
              {items.map((item) => (
                <Box key={item.id} sx={{ py: 1 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography fontWeight={700}>
                      #{item.id} · {deviceItems[item.deviceId]?.name || `Vehicle #${item.deviceId}`}{' '}
                      · {item.driverName}
                    </Typography>
                    <Chip
                      size="small"
                      label={permissionStatus(item, clock).label}
                      color={permissionStatus(item, clock).color}
                    />
                  </Stack>
                  <Typography variant="body2">
                    {item.purpose} · {item.destination} · {item.contactMethod}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {displayTime(item.startTime)} – {displayTime(item.endTime)}
                  </Typography>
                  {permissionStatus(item, clock).label === 'Finished' && (
                    <Typography variant="body2" color="text.secondary">
                      Permission ended; normal out-of-route alerts apply again.
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    Approved by manager #{item.approvedBy} at {displayTime(item.approvedAt)}
                    {item.cancelledAt &&
                      ` · Cancelled by manager #${item.cancelledBy} at ${displayTime(item.cancelledAt)}`}
                  </Typography>
                  {item.approvalNote && (
                    <Typography variant="body2">Approval note: {item.approvalNote}</Typography>
                  )}
                  {item.cancellationReason && (
                    <Typography variant="body2">Cancellation: {item.cancellationReason}</Typography>
                  )}
                  {item.status === 'approved' && new Date(item.endTime).getTime() > clock && (
                    <Stack spacing={1} sx={{ mt: 1 }}>
                      <TextField
                        size="small"
                        label="Cancellation reason"
                        value={cancellationReasons[item.id] || ''}
                        onChange={(event) =>
                          setCancellationReasons((previous) => ({
                            ...previous,
                            [item.id]: event.target.value,
                          }))
                        }
                        inputProps={{ maxLength: 500 }}
                      />
                      <Button
                        size="small"
                        color="inherit"
                        disabled={busy || !cancellationReasons[item.id]?.trim()}
                        onClick={() => cancel(item)}
                      >
                        Cancel permission
                      </Button>
                    </Stack>
                  )}
                </Box>
              ))}
            </Stack>
            {hasMore && (
              <Button size="small" disabled={listLoading} onClick={loadMore} sx={{ mt: 2 }}>
                Load older permissions
              </Button>
            )}
          </Paper>
        </Stack>
      </Box>
    </PageLayout>
  );
};

export default RouteAuthorizationsPage;
