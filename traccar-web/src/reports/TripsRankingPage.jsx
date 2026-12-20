import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import {
  Box,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import RouteRoundedIcon from '@mui/icons-material/RouteRounded';
import { formatDistance, formatTime } from '../common/util/formatter';
import { useAttributePreference } from '../common/util/preferences';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import ReportsMenu from './components/ReportsMenu';
import ReportFilter from './components/ReportFilter';
import TableShimmer from '../common/components/TableShimmer';
import useReportStyles from './common/useReportStyles';
import { useCatch, useCatchCallback } from '../reactHelper';
import fetchOrThrow from '../common/util/fetchOrThrow';
import exportExcel from '../common/util/exportExcel';
import { deviceEquality } from '../common/util/deviceEquality';
import { getRankingDeviceIds, rankTripsByDistance } from './common/tripsRanking';

const medalColors = {
  1: { color: '#6b4600', background: '#ffd24a' },
  2: { color: '#343a46', background: '#d8dde8' },
  3: { color: '#572b13', background: '#d99a70' },
};

const TripsRankingPage = () => {
  const { classes } = useReportStyles();
  const t = useTranslation();
  const theme = useTheme();

  const devices = useSelector(
    (state) => state.devices.items,
    deviceEquality(['id', 'name', 'groupId']),
  );
  const groups = useSelector((state) => state.groups.items);
  const distanceUnit = useAttributePreference('distanceUnit');

  const [items, setItems] = useState([]);
  const [scopeDeviceIds, setScopeDeviceIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [reportRange, setReportRange] = useState(null);

  const rankings = useMemo(
    () => rankTripsByDistance(items, devices, scopeDeviceIds),
    [devices, items, scopeDeviceIds],
  );

  const fleetDistance = useMemo(
    () => rankings.reduce((total, item) => total + item.distance, 0),
    [rankings],
  );
  const totalTrips = useMemo(
    () => rankings.reduce((total, item) => total + item.trips, 0),
    [rankings],
  );
  const highestDistance = rankings[0]?.distance || 0;

  const formattedRange = useMemo(() => {
    if (!reportRange) {
      return '';
    }
    const fromDate = formatTime(reportRange.from, 'date');
    const toDate = formatTime(reportRange.to, 'date');
    return fromDate === toDate ? fromDate : `${fromDate} – ${toDate}`;
  }, [reportRange]);

  const onShow = useCatchCallback(
    async ({ deviceIds, groupIds, from, to }) => {
      const query = new URLSearchParams({ from, to });
      deviceIds.forEach((deviceId) => query.append('deviceId', deviceId));
      groupIds.forEach((groupId) => query.append('groupId', groupId));

      const selectedDeviceIds = getRankingDeviceIds(deviceIds, groupIds, devices, groups);

      setLoading(true);
      setItems([]);
      setScopeDeviceIds(selectedDeviceIds);
      setReportRange(null);
      try {
        const response = await fetchOrThrow(`/api/reports/trips/summary?${query.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        setItems(await response.json());
        setReportRange({ from, to });
      } finally {
        setLoading(false);
      }
    },
    [devices, groups],
  );

  const onExport = useCatch(async () => {
    if (!rankings.length) {
      return;
    }

    const title = t('reportTripsRanking') || 'Trips Ranking';
    const rows = rankings.map((item) => ({
      Rank: item.rank,
      [t('sharedDevice')]: item.name,
      [t('deviceTotalDistance')]: formatDistance(item.distance, distanceUnit, t),
      Trips: item.trips,
      'Average Distance': formatDistance(
        item.trips > 0 ? item.distance / item.trips : 0,
        distanceUnit,
        t,
      ),
      'Fleet Share': `${(fleetDistance > 0 ? (item.distance / fleetDistance) * 100 : 0).toFixed(1)}%`,
    }));

    await exportExcel(title, 'trips-ranking.xlsx', new Map([[title, rows]]), theme);
  });

  const summaryItems = [
    {
      label: t('deviceTotalDistance'),
      value: formatDistance(fleetDistance, distanceUnit, t),
      icon: <RouteRoundedIcon />,
    },
    {
      label: 'Ranked Devices',
      value: rankings.length,
      icon: <DirectionsCarRoundedIcon />,
    },
    {
      label: t('reportTrips'),
      value: totalTrips,
      icon: <EmojiEventsRoundedIcon />,
    },
  ];

  return (
    <PageLayout menu={<ReportsMenu />} breadcrumbs={['reportTitle', 'reportTripsRanking']}>
      <div className={classes.container}>
        <div className={classes.containerMain}>
          <div className={classes.header}>
            <ReportFilter
              onShow={onShow}
              onExport={onExport}
              deviceType="multiple"
              loading={loading}
              formats={['xlsx']}
            />
          </div>

          {!loading && reportRange && (
            <>
              <Box
                component="section"
                aria-label="Trips ranking summary"
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    sm: 'repeat(2, minmax(0, 1fr))',
                    lg: 'repeat(4, minmax(0, 1fr))',
                  },
                  gap: 2,
                  px: 2,
                  pb: 2,
                }}
              >
                {summaryItems.map((item) => (
                  <Paper
                    key={item.label}
                    variant="outlined"
                    sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 2, borderRadius: 2 }}
                  >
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
                      {item.icon}
                    </Box>
                    <Box minWidth={0}>
                      <Typography variant="caption" color="text.secondary">
                        {item.label}
                      </Typography>
                      <Typography variant="h3" noWrap>
                        {item.value}
                      </Typography>
                    </Box>
                  </Paper>
                ))}
                <Paper
                  variant="outlined"
                  sx={{ display: 'flex', alignItems: 'center', p: 2, borderRadius: 2 }}
                >
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      {t('reportPeriod')}
                    </Typography>
                    <Typography variant="body1" fontWeight={680}>
                      {formattedRange}
                    </Typography>
                  </Box>
                </Paper>
              </Box>

              <Paper
                component="section"
                aria-label={t('reportTripsRanking') || 'Trips Ranking'}
                variant="outlined"
                sx={{ mx: 2, mb: 3, overflow: 'hidden', borderRadius: 2 }}
              >
                <Box sx={{ px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
                  <Typography variant="h3">{t('reportTripsRanking') || 'Trips Ranking'}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Devices ranked by valid trip distance within the selected period
                  </Typography>
                </Box>
                <Box
                  sx={{ overflowX: 'auto' }}
                  tabIndex={0}
                  aria-label="Scrollable trips ranking table"
                >
                  <Table sx={{ minWidth: 760 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell width={88}>Rank</TableCell>
                        <TableCell>{t('sharedDevice')}</TableCell>
                        <TableCell>{t('deviceTotalDistance')}</TableCell>
                        <TableCell align="right">{t('reportTrips')}</TableCell>
                        <TableCell align="right">Average Distance</TableCell>
                        <TableCell align="right">Fleet Share</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rankings.length ? (
                        rankings.map((item) => {
                          const fleetShare =
                            fleetDistance > 0 ? (item.distance / fleetDistance) * 100 : 0;
                          const progress =
                            highestDistance > 0 ? (item.distance / highestDistance) * 100 : 0;
                          const medal = item.distance > 0 ? medalColors[item.rank] : null;

                          return (
                            <TableRow key={item.deviceId} hover>
                              <TableCell>
                                <Box
                                  aria-label={`Rank ${item.rank}`}
                                  sx={{
                                    display: 'grid',
                                    placeItems: 'center',
                                    width: 32,
                                    height: 32,
                                    borderRadius: '50%',
                                    color: medal?.color || 'text.secondary',
                                    backgroundColor: medal?.background || 'action.hover',
                                    fontWeight: 750,
                                  }}
                                >
                                  {item.rank}
                                </Box>
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" fontWeight={680}>
                                  {item.name}
                                </Typography>
                              </TableCell>
                              <TableCell>
                                <Stack spacing={0.75} sx={{ minWidth: 180 }}>
                                  <Typography variant="body2" fontWeight={700}>
                                    {formatDistance(item.distance, distanceUnit, t)}
                                  </Typography>
                                  <LinearProgress
                                    variant="determinate"
                                    value={progress}
                                    color="secondary"
                                    aria-label={`${item.name} relative distance`}
                                    sx={{ height: 5, borderRadius: 999 }}
                                  />
                                </Stack>
                              </TableCell>
                              <TableCell align="right">{item.trips}</TableCell>
                              <TableCell align="right">
                                {formatDistance(
                                  item.trips > 0 ? item.distance / item.trips : 0,
                                  distanceUnit,
                                  t,
                                )}
                              </TableCell>
                              <TableCell align="right">{fleetShare.toFixed(1)}%</TableCell>
                            </TableRow>
                          );
                        })
                      ) : (
                        <TableRow>
                          <TableCell colSpan={6}>
                            <Typography color="text.secondary" align="center" sx={{ py: 4 }}>
                              {t('sharedNoData')}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </Box>
              </Paper>
            </>
          )}

          {loading && (
            <Table>
              <TableBody>
                <TableShimmer columns={6} />
              </TableBody>
            </Table>
          )}
        </div>
      </div>
    </PageLayout>
  );
};

export default TripsRankingPage;
