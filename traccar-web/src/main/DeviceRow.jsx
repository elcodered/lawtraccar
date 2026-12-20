import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';
import {
  IconButton,
  Tooltip,
  Avatar,
  ListItemAvatar,
  ListItemText,
  ListItemButton,
  Typography,
} from '@mui/material';
import BatteryFullIcon from '@mui/icons-material/BatteryFull';
import BatteryChargingFullIcon from '@mui/icons-material/BatteryChargingFull';
import Battery60Icon from '@mui/icons-material/Battery60';
import BatteryCharging60Icon from '@mui/icons-material/BatteryCharging60';
import Battery20Icon from '@mui/icons-material/Battery20';
import BatteryCharging20Icon from '@mui/icons-material/BatteryCharging20';
import ErrorIcon from '@mui/icons-material/Error';
import RouteRoundedIcon from '@mui/icons-material/RouteRounded';
import WrongLocationRoundedIcon from '@mui/icons-material/WrongLocationRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { devicesActions } from '../store';
import {
  formatAlarm,
  formatBoolean,
  formatPercentage,
  formatStatus,
  getStatusColor,
} from '../common/util/formatter';
import { useTranslation } from '../common/components/LocalizationProvider';
import { mapIconKey, mapIcons } from '../map/core/preloadImages';
import { useAdministrator } from '../common/util/permissions';
import EngineIcon from '../resources/images/data/engine.svg?react';
import { useAttributePreference } from '../common/util/preferences';
import GeofencesValue from '../common/components/GeofencesValue';
import DriverValue from '../common/components/DriverValue';
import { getDeviceActivityState, getDeviceConnectionStatus } from '../common/util/vehicleState';
import { getAssignedGeofenceIds, getGeofenceCompliance } from '../common/util/geofenceAssignments';
import MotionBar from './components/MotionBar';
import mediaUrl from '../common/util/mediaUrl';

dayjs.extend(relativeTime);

const useStyles = makeStyles()((theme) => ({
  icon: {
    width: '25px',
    height: '25px',
    objectFit: 'contain',
  },
  categoryIcon: {
    filter: 'brightness(0) invert(1)',
  },
  avatar: {
    transition: 'background-color 180ms ease, box-shadow 180ms ease',
  },
  runningAvatar: {
    backgroundColor: '#00a63c',
    boxShadow: '0 0 0 3px rgba(0, 166, 60, 0.18)',
  },
  stationaryAvatar: {
    backgroundColor: '#0067ff',
    boxShadow: '0 0 0 3px rgba(0, 103, 255, 0.18)',
  },
  offlineAvatar: {
    backgroundColor: theme.palette.neutral.main,
  },
  stateLine: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(0.75),
    minWidth: 0,
  },
  stateDot: {
    width: 7,
    height: 7,
    flex: '0 0 7px',
    borderRadius: '50%',
    backgroundColor: 'currentColor',
    boxShadow: '0 0 0 2px color-mix(in srgb, currentColor 18%, transparent)',
  },
  reconnectingDot: {
    opacity: 0.45,
  },
  routeIndicator: {
    width: 28,
    height: 28,
    flex: '0 0 28px',
    display: 'inline-grid',
    placeItems: 'center',
    borderRadius: '50%',
  },
  onRoute: {
    color: theme.palette.success.main,
    backgroundColor: `color-mix(in srgb, ${theme.palette.success.main} 12%, transparent)`,
  },
  outOfRoute: {
    color: theme.palette.error.main,
    backgroundColor: `color-mix(in srgb, ${theme.palette.error.main} 14%, transparent)`,
    boxShadow: `0 0 0 1px color-mix(in srgb, ${theme.palette.error.main} 35%, transparent)`,
  },
  approvedRoute: {
    color: theme.palette.info.main,
    backgroundColor: `color-mix(in srgb, ${theme.palette.info.main} 14%, transparent)`,
  },
  unknownRoute: {
    color: theme.palette.text.disabled,
    backgroundColor: theme.palette.action.hover,
  },
  running: {
    color: '#20bd52',
  },
  stationary: {
    color: '#3182ff',
  },
  batteryText: {
    fontSize: '0.75rem',
    fontWeight: 'normal',
    lineHeight: '0.875rem',
  },
  success: {
    color: theme.palette.success.main,
  },
  warning: {
    color: theme.palette.warning.main,
  },
  error: {
    color: theme.palette.error.main,
  },
  neutral: {
    color: theme.palette.neutral.main,
  },
  selected: {
    backgroundColor: theme.palette.action.selected,
  },
}));

const DeviceRow = ({
  devices,
  geofenceAssignments = {},
  activeRouteAuthorizations = {},
  now,
  index,
  style,
}) => {
  const { classes, cx } = useStyles();
  const dispatch = useDispatch();
  const t = useTranslation();

  const admin = useAdministrator();
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);

  const item = devices[index];
  const icon = mediaUrl(item.uniqueId, item.attributes?.deviceIcon);
  const fallbackIcon = mapIcons[mapIconKey(item.category)];
  const position = useSelector((state) => state.session.positions[item.id]);
  const geofences = useSelector((state) => state.geofences.items);
  const geofenceAssignment = geofenceAssignments[item.id];
  const assignedGeofenceIds = getAssignedGeofenceIds(geofenceAssignment);
  const routeCompliance = getGeofenceCompliance(position, geofenceAssignment);
  const routeApproval = activeRouteAuthorizations[item.id];
  const approvedOutside = routeCompliance === 'outOfRoute' && Boolean(routeApproval);
  const fixBeforeApproval =
    approvedOutside &&
    position?.fixTime &&
    new Date(position.fixTime) < new Date(routeApproval.startTime);
  const assignedGeofenceNames = assignedGeofenceIds
    .map((id) => geofences[id]?.name)
    .filter(Boolean)
    .join(', ');
  const routeStatusLabel =
    routeCompliance === 'onRoute'
      ? 'On route'
      : routeCompliance === 'outOfRoute'
        ? approvedOutside
          ? 'Approved off-route'
          : 'Out of route'
        : routeCompliance === 'unknown'
          ? 'Route status unavailable'
          : null;

  const activityState = getDeviceActivityState(item, position, now);
  const connectionStatus = getDeviceConnectionStatus(item, now);
  const reconnecting = item.status !== 'online' && Boolean(activityState);
  const statusTooltip = `${formatStatus(connectionStatus, t)}${item.lastUpdate ? ` · ${t('deviceLastUpdate')}: ${dayjs(item.lastUpdate).fromNow()}` : ''}`;

  const activityLabel =
    activityState === 'running'
      ? t('positionRunning') || 'Running'
      : activityState === 'parked'
        ? t('positionParked') || 'Parked'
        : activityState === 'standby'
          ? t('positionStandby') || 'Standby'
          : null;

  const activityClass =
    activityState === 'running'
      ? classes.running
      : activityState === 'parked' || activityState === 'standby'
        ? classes.stationary
        : classes[getStatusColor(connectionStatus)];

  const avatarClass =
    activityState === 'running'
      ? classes.runningAvatar
      : activityState === 'parked' || activityState === 'standby'
        ? classes.stationaryAvatar
        : classes.offlineAvatar;

  const devicePrimary = useAttributePreference('devicePrimary', 'name');
  const deviceSecondary = useAttributePreference('deviceSecondary', '');

  const resolveFieldValue = (field) => {
    if (field === 'geofenceIds') {
      const geofenceIds = position?.geofenceIds;
      return geofenceIds?.length ? <GeofencesValue geofenceIds={geofenceIds} /> : null;
    }
    if (field === 'driverUniqueId') {
      const driverUniqueId = position?.attributes?.driverUniqueId;
      return driverUniqueId ? <DriverValue driverUniqueId={driverUniqueId} /> : null;
    }
    if (field === 'motion') {
      return <MotionBar deviceId={item.id} />;
    }
    return item[field];
  };

  const primaryValue = resolveFieldValue(devicePrimary);
  const secondaryValue = resolveFieldValue(deviceSecondary);

  const secondaryText = () => {
    let status;
    if (activityLabel) {
      status = activityLabel;
    } else if (
      connectionStatus === 'online' ||
      !item.lastUpdate ||
      !dayjs(item.lastUpdate).isValid()
    ) {
      status = formatStatus(connectionStatus, t);
    } else {
      status = dayjs(item.lastUpdate).fromNow();
    }
    return (
      <>
        {secondaryValue && (
          <>
            {secondaryValue}
            {' • '}
          </>
        )}
        <Tooltip title={statusTooltip}>
          <span className={`${classes.stateLine} ${activityClass}`}>
            <span
              className={cx(classes.stateDot, reconnecting && classes.reconnectingDot)}
              aria-hidden="true"
            />
            {status}
          </span>
        </Tooltip>
      </>
    );
  };

  return (
    <div style={style}>
      <ListItemButton
        key={item.id}
        onClick={() => dispatch(devicesActions.selectId(item.id))}
        disabled={!admin && item.disabled}
        selected={selectedDeviceId === item.id}
        className={selectedDeviceId === item.id ? classes.selected : null}
        aria-label={`${item.name}: ${activityLabel || formatStatus(connectionStatus, t)}${reconnecting ? `, ${statusTooltip}` : ''}${routeStatusLabel ? `, ${routeStatusLabel}` : ''}`}
      >
        <ListItemAvatar>
          <Avatar className={`${classes.avatar} ${avatarClass}`}>
            <img
              className={cx(classes.icon, !icon && classes.categoryIcon)}
              src={icon || fallbackIcon}
              alt=""
            />
          </Avatar>
        </ListItemAvatar>
        <ListItemText
          primary={primaryValue}
          secondary={secondaryText()}
          slots={{
            primary: Typography,
            secondary: Typography,
          }}
          slotProps={{
            primary: { noWrap: true },
            secondary: { noWrap: true },
          }}
        />
        {routeStatusLabel && (
          <Tooltip
            title={
              approvedOutside
                ? `Approved off-route #${routeApproval.id}${fixBeforeApproval ? ' · Last GPS fix was before approval' : ''}`
                : `${routeStatusLabel}${assignedGeofenceNames ? ` · ${assignedGeofenceNames}` : ''}`
            }
          >
            <span
              className={`${classes.routeIndicator} ${
                approvedOutside
                  ? classes.approvedRoute
                  : routeCompliance === 'onRoute'
                    ? classes.onRoute
                    : routeCompliance === 'outOfRoute'
                      ? classes.outOfRoute
                      : classes.unknownRoute
              }`}
              role="img"
              aria-label={routeStatusLabel}
            >
              {approvedOutside ? (
                <VerifiedRoundedIcon fontSize="small" />
              ) : routeCompliance === 'outOfRoute' ? (
                <WrongLocationRoundedIcon fontSize="small" />
              ) : (
                <RouteRoundedIcon fontSize="small" />
              )}
            </span>
          </Tooltip>
        )}
        {position && (
          <>
            {position.attributes.hasOwnProperty('alarm') && (
              <Tooltip title={`${t('eventAlarm')}: ${formatAlarm(position.attributes.alarm, t)}`}>
                <IconButton size="small">
                  <ErrorIcon fontSize="small" className={classes.error} />
                </IconButton>
              </Tooltip>
            )}
            {position.attributes.hasOwnProperty('ignition') && (
              <Tooltip
                title={`${t('positionIgnition')}: ${formatBoolean(position.attributes.ignition, t)}`}
              >
                <IconButton size="small">
                  {position.attributes.ignition ? (
                    <EngineIcon width={20} height={20} className={classes.success} />
                  ) : (
                    <EngineIcon width={20} height={20} className={classes.neutral} />
                  )}
                </IconButton>
              </Tooltip>
            )}
            {position.attributes.hasOwnProperty('batteryLevel') && (
              <Tooltip
                title={`${t('positionBatteryLevel')}: ${formatPercentage(position.attributes.batteryLevel)}`}
              >
                <IconButton size="small">
                  {(position.attributes.batteryLevel > 70 &&
                    (position.attributes.charge ? (
                      <BatteryChargingFullIcon fontSize="small" className={classes.success} />
                    ) : (
                      <BatteryFullIcon fontSize="small" className={classes.success} />
                    ))) ||
                    (position.attributes.batteryLevel > 30 &&
                      (position.attributes.charge ? (
                        <BatteryCharging60Icon fontSize="small" className={classes.warning} />
                      ) : (
                        <Battery60Icon fontSize="small" className={classes.warning} />
                      ))) ||
                    (position.attributes.charge ? (
                      <BatteryCharging20Icon fontSize="small" className={classes.error} />
                    ) : (
                      <Battery20Icon fontSize="small" className={classes.error} />
                    ))}
                </IconButton>
              </Tooltip>
            )}
          </>
        )}
      </ListItemButton>
    </div>
  );
};

export default DeviceRow;
