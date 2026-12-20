import { useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import {
  Alert,
  Box,
  Button,
  Checkbox,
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
import { useDeviceReadonly } from '../common/util/permissions';
import { useAsyncTask } from '../reactHelper';
import { devicesActions } from '../store';
import SettingsMenu from './components/SettingsMenu';

const GroupAssignmentsPage = () => {
  const dispatch = useDispatch();
  const t = useTranslation();
  const readonly = useDeviceReadonly();
  const [devices, setDevices] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [filterGroupId, setFilterGroupId] = useState('');
  const [targetGroupId, setTargetGroupId] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [page, setPage] = useState(0);

  useAsyncTask(async ({ signal }) => {
    setLoading(true);
    try {
      const responses = await Promise.all([
        fetchOrThrow('/api/devices?all=true', { signal }),
        fetchOrThrow('/api/groups?all=true', { signal }),
      ]);
      const [deviceItems, groupItems] = await Promise.all(
        responses.map((response) => response.json()),
      );
      if (!signal.aborted) {
        setDevices(deviceItems);
        setGroups(groupItems);
      }
    } catch (failure) {
      if (!signal.aborted) setError(`Could not load devices and groups: ${failure.message}`);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  const groupNames = useMemo(() => {
    const byId = Object.fromEntries(groups.map((group) => [group.id, group]));
    return Object.fromEntries(
      groups.map((group) => {
        const names = [];
        const visited = new Set();
        let current = group;
        while (current && !visited.has(current.id)) {
          names.unshift(current.name);
          visited.add(current.id);
          current = byId[current.groupId];
        }
        return [group.id, names.join(' / ')];
      }),
    );
  }, [groups]);

  const filteredDevices = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return devices.filter(
      (device) =>
        (filterGroupId === '' || device.groupId === Number(filterGroupId)) &&
        (!query ||
          [device.name, device.uniqueId, groupNames[device.groupId]].some((value) =>
            value?.toLocaleLowerCase().includes(query),
          )),
    );
  }, [devices, filterGroupId, groupNames, search]);

  const pageDevices = filteredDevices.slice(page * 50, page * 50 + 50);
  const pageIds = pageDevices.map((device) => device.id);
  const selectedSet = new Set(selectedIds);
  const selectedOnPage = pageIds.filter((id) => selectedSet.has(id)).length;
  const allPageSelected = pageIds.length > 0 && selectedOnPage === pageIds.length;
  const destinationId = Number(targetGroupId);
  const changedDevices = devices.filter(
    (device) => selectedSet.has(device.id) && (device.groupId || 0) !== destinationId,
  );

  const selectPage = () => {
    setSelectedIds((current) =>
      allPageSelected
        ? current.filter((id) => !pageIds.includes(id))
        : [...new Set([...current, ...pageIds])],
    );
  };

  const saveChanges = async () => {
    setConfirmOpen(false);
    setSaving(true);
    setError('');
    setSuccess('');
    setProgress(0);
    let updated = 0;
    try {
      for (const device of changedDevices) {
        await fetchOrThrow(`/api/devices/${device.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...device, groupId: destinationId }),
        });
        updated += 1;
        setProgress(updated);
      }
      setSuccess(`${updated} device${updated === 1 ? '' : 's'} updated.`);
      setSelectedIds([]);
    } catch (failure) {
      setError(`Updated ${updated} devices, then stopped: ${failure.message}`);
    } finally {
      try {
        const response = await fetchOrThrow('/api/devices?all=true');
        const refreshed = await response.json();
        setDevices(refreshed);
        dispatch(devicesActions.update(refreshed));
      } catch (failure) {
        setError(`Could not refresh device groups: ${failure.message}`);
      }
      setSaving(false);
    }
  };

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'settingsGroups']}>
      <Box sx={{ width: '100%', maxWidth: 1280, mx: 'auto', p: { xs: 2, md: 3 } }}>
        <Typography variant="h2" component="h1" sx={{ mb: 1 }}>
          Manage device groups
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          Select devices and assign them to a group. Each device has one direct group; parent groups
          are shown in its group path.
        </Typography>

        <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 3 }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label="Search devices"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              sx={{ flex: 1 }}
            />
            <TextField
              select
              label="Show group"
              value={filterGroupId}
              onChange={(event) => {
                setFilterGroupId(event.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 220 }}
            >
              <MenuItem value="">All groups</MenuItem>
              <MenuItem value="0">No group</MenuItem>
              {groups.map((group) => (
                <MenuItem key={group.id} value={group.id}>
                  {groupNames[group.id]}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </Paper>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {success && (
          <Alert severity="success" sx={{ mb: 2 }}>
            {success}
          </Alert>
        )}

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          alignItems="center"
          sx={{ mb: 2 }}
        >
          <Typography sx={{ flex: 1 }}>
            {saving
              ? `Updating ${progress} of ${changedDevices.length} devices…`
              : `${selectedIds.length} of ${devices.length} devices selected`}
          </Typography>
          <Button
            onClick={() =>
              setSelectedIds((current) => [
                ...new Set([...current, ...filteredDevices.map((device) => device.id)]),
              ])
            }
            disabled={loading || saving || !filteredDevices.length}
          >
            Select all filtered ({filteredDevices.length})
          </Button>
          <Button onClick={() => setSelectedIds([])} disabled={!selectedIds.length || saving}>
            Clear
          </Button>
          <TextField
            select
            size="small"
            label="Move selected to"
            value={targetGroupId}
            onChange={(event) => setTargetGroupId(event.target.value)}
            disabled={loading || saving}
            sx={{ minWidth: 220 }}
          >
            <MenuItem value="">Choose a group</MenuItem>
            <MenuItem value="0">No group</MenuItem>
            {groups.map((group) => (
              <MenuItem key={group.id} value={group.id}>
                {groupNames[group.id]}
              </MenuItem>
            ))}
          </TextField>
          <Button
            variant="contained"
            onClick={() => setConfirmOpen(true)}
            disabled={
              readonly || loading || saving || !changedDevices.length || targetGroupId === ''
            }
          >
            Apply to selected
          </Button>
        </Stack>

        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          {loading ? (
            <Stack alignItems="center" sx={{ py: 8 }}>
              <CircularProgress />
            </Stack>
          ) : !filteredDevices.length ? (
            <Typography sx={{ p: 4 }}>No devices match the current filters.</Typography>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table sx={{ minWidth: 600 }}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={allPageSelected}
                        indeterminate={selectedOnPage > 0 && !allPageSelected}
                        onChange={selectPage}
                        disabled={saving}
                        inputProps={{ 'aria-label': 'Select page' }}
                      />
                    </TableCell>
                    <TableCell>{t('sharedDevice')}</TableCell>
                    <TableCell>{t('deviceIdentifier')}</TableCell>
                    <TableCell>Current group</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pageDevices.map((device) => (
                    <TableRow key={device.id} hover>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={selectedSet.has(device.id)}
                          onChange={() =>
                            setSelectedIds((current) =>
                              current.includes(device.id)
                                ? current.filter((id) => id !== device.id)
                                : [...current, device.id],
                            )
                          }
                          disabled={saving}
                          inputProps={{ 'aria-label': `Select ${device.name}` }}
                        />
                      </TableCell>
                      <TableCell>{device.name}</TableCell>
                      <TableCell>{device.uniqueId}</TableCell>
                      <TableCell>{groupNames[device.groupId] || 'No group'}</TableCell>
                    </TableRow>
                  ))}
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

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <DialogTitle>Update device groups?</DialogTitle>
        <DialogContent>
          {changedDevices.length} selected device{changedDevices.length === 1 ? '' : 's'} will move
          to {destinationId ? groupNames[destinationId] : 'No group'}.
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>{t('sharedCancel')}</Button>
          <Button variant="contained" onClick={saveChanges}>
            Update groups
          </Button>
        </DialogActions>
      </Dialog>
    </PageLayout>
  );
};

export default GroupAssignmentsPage;
