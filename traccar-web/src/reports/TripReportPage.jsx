import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import {
  Box,
  IconButton,
  Checkbox,
  FormControlLabel,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import GpsFixedIcon from '@mui/icons-material/GpsFixed';
import LocationSearchingIcon from '@mui/icons-material/LocationSearching';
import RouteIcon from '@mui/icons-material/Route';
import {
  formatAddress,
  formatDistance,
  formatSpeed,
  formatVolume,
  formatTime,
  formatNumericHours,
} from '../common/util/formatter';
import ReportFilter from './components/ReportFilter';
import { useAttributePreference, usePreference } from '../common/util/preferences';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import SelectField from '../common/components/SelectField';
import ReportsMenu from './components/ReportsMenu';
import ColumnSelect from './components/ColumnSelect';
import ResizeHandle from './components/ResizeHandle';
import usePersistedState from '../common/util/usePersistedState';
import { useCatch, useCatchCallback, useAsyncTask } from '../reactHelper';
import useReportStyles from './common/useReportStyles';
import MapView from '../map/core/MapView';
import MapRoutePath from '../map/MapRoutePath';
import AddressValue from '../common/components/AddressValue';
import TableShimmer from '../common/components/TableShimmer';
import MapMarkers from '../map/MapMarkers';
import MapCamera from '../map/MapCamera';
import MapGeofence from '../map/MapGeofence';
import scheduleReport from './common/scheduleReport';
import MapScale from '../map/MapScale';
import fetchOrThrow from '../common/util/fetchOrThrow';
import useReportExport from './common/useReportExport';
import { useRestriction } from '../common/util/permissions';
import { deviceEquality } from '../common/util/deviceEquality';

const columnsArray = [
  ['startTime', 'reportStartTime'],
  ['startOdometer', 'reportStartOdometer'],
  ['startAddress', 'reportStartAddress'],
  ['endTime', 'reportEndTime'],
  ['endOdometer', 'reportEndOdometer'],
  ['endAddress', 'reportEndAddress'],
  ['distance', 'sharedDistance'],
  ['averageSpeed', 'reportAverageSpeed'],
  ['maxSpeed', 'reportMaximumSpeed'],
  ['duration', 'reportDuration'],
  ['spentFuel', 'reportSpentFuel'],
  ['driverName', 'sharedDriver'],
  ['business', 'sharedType'],
];
const columnsMap = new Map(columnsArray);

const TripReportPage = () => {
  const theme = useTheme();
  const navigate = useNavigate();
  const { classes } = useReportStyles();
  const t = useTranslation();
  const exportReport = useReportExport();
  const readonly = useRestriction('readonly');

  const devices = useSelector((state) => state.devices.items, deviceEquality(['id', 'name']));

  const distanceUnit = useAttributePreference('distanceUnit');
  const speedUnit = useAttributePreference('speedUnit');
  const volumeUnit = useAttributePreference('volumeUnit');
  const coordinateFormat = usePreference('coordinateFormat');

  const [columns, setColumns] = usePersistedState('tripColumns', [
    'startTime',
    'endTime',
    'distance',
    'averageSpeed',
  ]);
  const [tripType, setTripType] = useState(null);

  const filteredItems = items.filter(
    (item) => !tripType || item.business === (tripType === 'business'),
  );
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [reportRange, setReportRange] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [route, setRoute] = useState(null);

  const totalDistance = useMemo(
    () =>
      items.reduce((total, item) => {
        const distance = Number(item.distance);
        return Number.isFinite(distance) && distance > 0 ? total + distance : total;
      }, 0),
    [items],
  );

  const formattedReportRange = useMemo(() => {
    if (!reportRange) {
      return '';
    }
    const fromDate = formatTime(reportRange.from, 'date');
    const toDate = formatTime(reportRange.to, 'date');
    return fromDate === toDate ? fromDate : `${fromDate} – ${toDate}`;
  }, [reportRange]);

  const createMarkers = () => [
    {
      latitude: selectedItem.startLat,
      longitude: selectedItem.startLon,
      image: 'start-success',
    },
    {
      latitude: selectedItem.endLat,
      longitude: selectedItem.endLon,
      image: 'finish-error',
    },
  ];

  useAsyncTask(
    async ({ signal }) => {
      if (selectedItem) {
        const query = new URLSearchParams({
          deviceId: selectedItem.deviceId,
          from: selectedItem.startTime,
          to: selectedItem.endTime,
        });
        const response = await fetchOrThrow(`api/reports/route?${query.toString()}`, {
          headers: { Accept: 'application/json' },
          signal,
        });
        setRoute(await response.json());
      } else {
        setRoute(null);
      }
    },
    [selectedItem],
  );

  const onShow = useCatchCallback(async ({ deviceIds, groupIds, from, to }) => {
    const query = new URLSearchParams({ from, to });
    deviceIds.forEach((deviceId) => query.append('deviceId', deviceId));
    groupIds.forEach((groupId) => query.append('groupId', groupId));
    setLoading(true);
    setItems([]);
    setReportRange(null);
    setSelectedItem(null);
    try {
      const response = await fetchOrThrow(`api/reports/trips?${query.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      setItems(await response.json());
      setReportRange({ from, to });
    } finally {
      setLoading(false);
    }
  }, []);

  const onBusinessChange = useCatch(async (item, business) => {
    await fetchOrThrow(`api/positions/${item.startPositionId}/business?business=${business}`, {
      method: 'PUT',
    });
    setItems((previous) =>
      previous.map((entry) => (entry === item ? { ...entry, business } : entry)),
    );
    setSelectedItem(null);
  });

  const onExport = useCatch(async (options) => {
    const sheets = new Map();
    filteredItems.forEach((item) => {
      const deviceName = devices[item.deviceId].name;
      if (!sheets.has(deviceName)) {
        sheets.set(deviceName, []);
      }
      const row = {};
      columns.forEach((key) => {
        const header = t(columnsMap.get(key));
        if (key === 'startAddress') {
          row[header] = formatAddress(
            {
              address: item.startAddress,
              latitude: item.startLat,
              longitude: item.startLon,
            },
            coordinateFormat,
          );
        } else if (key === 'endAddress') {
          row[header] = formatAddress(
            {
              address: item.endAddress,
              latitude: item.endLat,
              longitude: item.endLon,
            },
            coordinateFormat,
          );
        } else {
          row[header] = formatValue(item, key);
        }
      });
      sheets.get(deviceName).push(row);
    });
    await exportReport(t('reportTrips'), 'trips', sheets, options);
  });

  const onSchedule = useCatch(async (deviceIds, groupIds, report) => {
    report.type = 'trips';
    await scheduleReport(deviceIds, groupIds, report);
    navigate('/reports/scheduled');
  });

  const navigateToReplay = (item) => {
    navigate({
      pathname: '/replay',
      search: new URLSearchParams({
        from: item.startTime,
        to: item.endTime,
        deviceId: item.deviceId,
      }).toString(),
    });
  };

  const formatValue = (item, key) => {
    const value = item[key];
    switch (key) {
      case 'deviceId':
        return devices[value].name;
      case 'business':
        return t(value ? 'positionBusiness' : 'reportPrivate');
      case 'startTime':
      case 'endTime':
        return formatTime(value, 'minutes');
      case 'startOdometer':
      case 'endOdometer':
      case 'distance':
        return formatDistance(value, distanceUnit, t);
      case 'averageSpeed':
      case 'maxSpeed':
        return value > 0 ? formatSpeed(value, speedUnit, t) : null;
      case 'duration':
        return formatNumericHours(value, t);
      case 'spentFuel':
        return value > 0 ? formatVolume(value, volumeUnit, t) : null;
      case 'startAddress':
        return (
          <AddressValue
            latitude={item.startLat}
            longitude={item.startLon}
            originalAddress={value}
          />
        );
      case 'endAddress':
        return (
          <AddressValue latitude={item.endLat} longitude={item.endLon} originalAddress={value} />
        );
      default:
        return value;
    }
  };

  return (
    <PageLayout menu={<ReportsMenu />} breadcrumbs={['reportTitle', 'reportTrips']}>
      <div className={classes.container}>
        {selectedItem && (
          <>
            <div className={classes.containerMap}>
              <MapView>
                <MapGeofence />
                {route && (
                  <>
                    <MapRoutePath positions={route} />
                    <MapMarkers markers={createMarkers()} />
                    <MapCamera positions={route} />
                  </>
                )}
              </MapView>
              <MapScale />
            </div>
            <ResizeHandle />
          </>
        )}
        <div className={classes.containerMain}>
          <div className={classes.header}>
            <ReportFilter
              onShow={onShow}
              onExport={onExport}
              onSchedule={onSchedule}
              deviceType="multiple"
              loading={loading}
              formats={['xlsx', 'pdf']}
            >
              <div className={classes.filterItem}>
                <SelectField
                  fullWidth
                  label={t('sharedType')}
                  value={tripType}
                  data={[
                    { id: 'business', name: t('positionBusiness') },
                    { id: 'private', name: t('reportPrivate') },
                  ]}
                  onChange={(event) => {
                    setTripType(event.target.value);
                    setSelectedItem(null);
                  }}
                />
              </div>
              <ColumnSelect columns={columns} setColumns={setColumns} columnsArray={columnsArray} />
            </ReportFilter>
          </div>
          {!loading && reportRange && (
            <Paper
              component="section"
              aria-label={t('deviceTotalDistance')}
              variant="outlined"
              sx={{
                mx: 2,
                mb: 2,
                p: 2,
                borderRadius: 2,
                backgroundColor: 'background.paper',
                '@media print': {
                  mx: 0,
                  boxShadow: 'none',
                },
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                justifyContent="space-between"
              >
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box
                    aria-hidden="true"
                    sx={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 40,
                      height: 40,
                      flex: '0 0 auto',
                      borderRadius: 1.5,
                      color: 'secondary.main',
                      backgroundColor:
                        theme.palette.mode === 'dark'
                          ? 'rgba(139, 154, 255, 0.12)'
                          : 'rgba(35, 56, 212, 0.08)',
                    }}
                  >
                    <RouteIcon fontSize="small" />
                  </Box>
                  <Box>
                    <Typography variant="body2" color="text.secondary">
                      {t('deviceTotalDistance')}
                    </Typography>
                    <Typography variant="h3" component="p">
                      {formatDistance(totalDistance, distanceUnit, t)}
                    </Typography>
                  </Box>
                </Stack>
                <Stack
                  direction={{ xs: 'row', sm: 'column' }}
                  spacing={{ xs: 1, sm: 0.25 }}
                  alignItems={{ xs: 'center', sm: 'flex-end' }}
                >
                  <Typography variant="body2" fontWeight={650}>
                    {items.length} {t('reportTrips')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formattedReportRange}
                  </Typography>
                </Stack>
              </Stack>
            </Paper>
          )}
          <Table>
            <TableHead>
              <TableRow>
                <TableCell className={classes.columnAction} />
                <TableCell>{t('sharedDevice')}</TableCell>
                {columns.map((key) => (
                  <TableCell key={key}>{t(columnsMap.get(key))}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {!loading ? (
                filteredItems.map((item) => (
                  <TableRow key={item.startPositionId}>
                    <TableCell className={classes.columnAction} padding="none">
                      <div className={classes.columnActionContainer}>
                        {selectedItem === item ? (
                          <IconButton size="small" onClick={() => setSelectedItem(null)}>
                            <GpsFixedIcon fontSize="small" />
                          </IconButton>
                        ) : (
                          <IconButton size="small" onClick={() => setSelectedItem(item)}>
                            <LocationSearchingIcon fontSize="small" />
                          </IconButton>
                        )}
                        <IconButton size="small" onClick={() => navigateToReplay(item)}>
                          <RouteIcon fontSize="small" />
                        </IconButton>
                      </div>
                    </TableCell>
                    <TableCell>{devices[item.deviceId].name}</TableCell>
                    {columns.map((key) => (
                      <TableCell key={key}>
                        {key === 'business' && !readonly ? (
                          <FormControlLabel
                            sx={{ display: 'flex' }}
                            label={t('positionBusiness')}
                            slotProps={{ typography: { variant: 'body2' } }}
                            control={
                              <Checkbox
                                size="small"
                                sx={{ py: 0 }}
                                checked={item.business}
                                onChange={(event) => onBusinessChange(item, event.target.checked)}
                              />
                            }
                          />
                        ) : (
                          formatValue(item, key)
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableShimmer columns={columns.length + 2} startAction />
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </PageLayout>
  );
};

export default TripReportPage;
