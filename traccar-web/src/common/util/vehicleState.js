export const ENGINE_RUNNING_VOLTAGE = 13.2;
export const STANDBY_THRESHOLD_MS = 3 * 60 * 1000;
export const MOVING_SPEED_THRESHOLD = 0.5;
export const CONNECTION_GRACE_PERIOD_MS = 2 * 60 * 1000;
const CONNECTION_CLOCK_TOLERANCE_MS = 5000;
const EARLIEST_VALID_POSITION_TIME = Date.UTC(2000, 0, 1);
const MAX_FUTURE_POSITION_DRIFT_MS = 24 * 60 * 60 * 1000;

const toFiniteNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const toTimestamp = (value) => {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
};

export const getPositionTime = (position, now = Date.now()) => {
  const latestValidTime = now + MAX_FUTURE_POSITION_DRIFT_MS;

  for (const value of [position?.fixTime, position?.serverTime, position?.deviceTime]) {
    const timestamp = toTimestamp(value);
    if (
      timestamp !== null &&
      timestamp >= EARLIEST_VALID_POSITION_TIME &&
      timestamp <= latestValidTime
    ) {
      return timestamp;
    }
  }

  return null;
};

export const getVehicleVoltage = (position) => {
  const power = toFiniteNumber(position?.attributes?.power);
  if (power !== null && power > 0) {
    return power;
  }

  // ST-901 V8 messages expose external power as tenths of a volt in IO field 7.
  if (position?.protocol === 'h02') {
    const rawPower = toFiniteNumber(position?.attributes?.io7);
    const voltage = rawPower !== null ? rawPower / 10 : null;
    if (voltage !== null && voltage >= 5 && voltage <= 36) {
      return voltage;
    }
  }

  return null;
};

export const isVehicleMoving = (position) => {
  const motion = position?.attributes?.motion;
  const speed = toFiniteNumber(position?.speed);

  // Some trackers keep reporting a stale false motion flag after GPS speed becomes positive.
  // A small threshold avoids classifying stationary GPS drift as a running vehicle.
  return motion === true || (speed !== null && speed > MOVING_SPEED_THRESHOLD);
};

export const isPositionNewer = (candidate, current) => {
  if (!current) return true;

  const candidateTime = getPositionTime(candidate);
  const currentTime = getPositionTime(current);
  if (candidateTime === null) return currentTime === null;
  if (currentTime === null) return true;
  if (candidateTime !== currentTime) return candidateTime > currentTime;

  const candidateId = toFiniteNumber(candidate?.id);
  const currentId = toFiniteNumber(current?.id);
  return candidateId === null || currentId === null || candidateId >= currentId;
};

export const isEngineRunning = (voltage) => voltage >= ENGINE_RUNNING_VOLTAGE;

export const getStationaryState = (position) => {
  const voltage = getVehicleVoltage(position);
  if (voltage !== null) {
    return isEngineRunning(voltage) ? 'standby' : 'parked';
  }

  const ignition = position?.attributes?.ignition;
  return ignition === false ? 'parked' : 'standby';
};

export const getDeviceConnectionStatus = (device, now = Date.now()) => {
  const lastUpdate = new Date(device.lastUpdate).getTime();
  const elapsed = now - lastUpdate;
  if (
    !device.lastUpdate ||
    !Number.isFinite(lastUpdate) ||
    lastUpdate < EARLIEST_VALID_POSITION_TIME ||
    elapsed < -CONNECTION_CLOCK_TOLERANCE_MS
  ) {
    return device.status === 'offline' ? 'offline' : 'unknown';
  }
  // Connectivity on the map reflects recent communication, including brief TCP gaps.
  return elapsed < CONNECTION_GRACE_PERIOD_MS ? 'online' : 'offline';
};

export const getDeviceActivityState = (device, position, now = Date.now()) => {
  if (getDeviceConnectionStatus(device, now) !== 'online') {
    return null;
  }
  if (!position) {
    return device.status === 'online' ? 'standby' : null;
  }
  return isVehicleMoving(position) ? 'running' : getStationaryState(position);
};

export const formatStandbyDuration = (value, t) => {
  const totalMinutes = Math.max(0, Math.floor(value / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const hourUnit = t?.('sharedHourAbbreviation') || 'h';
  const minuteUnit = t?.('sharedMinuteAbbreviation') || 'm';

  if (days > 0) {
    return `${days}d ${hours}${hourUnit}`;
  }
  if (hours > 0) {
    return `${hours}${hourUnit} ${minutes}${minuteUnit}`;
  }
  return `${minutes}${minuteUnit}`;
};

export const getStationarySegments = (positions, threshold = STANDBY_THRESHOLD_MS) => {
  const segments = [];
  let startIndex = null;

  const addSegment = (endIndex) => {
    if (startIndex === null || endIndex < startIndex) return;

    const startTime = getPositionTime(positions[startIndex]);
    const endTime = getPositionTime(positions[endIndex]);
    if (startTime === null || endTime === null) return;
    const duration = endTime - startTime;
    if (!Number.isFinite(duration) || duration < threshold) return;

    const stationaryPositions = positions.slice(startIndex, endIndex + 1);
    const latitude =
      stationaryPositions.reduce((total, item) => total + item.latitude, 0) /
      stationaryPositions.length;
    const longitude =
      stationaryPositions.reduce((total, item) => total + item.longitude, 0) /
      stationaryPositions.length;

    segments.push({
      startIndex,
      endIndex,
      startTime,
      endTime,
      duration,
      latitude,
      longitude,
      state: getStationaryState(positions[endIndex]),
    });
  };

  positions.forEach((position, index) => {
    if (!isVehicleMoving(position)) {
      if (startIndex === null) startIndex = index;
    } else if (startIndex !== null) {
      addSegment(index - 1);
      startIndex = null;
    }
  });

  if (startIndex !== null) {
    addSegment(positions.length - 1);
  }

  return segments;
};

export const getReplayActivitySegments = (positions) => {
  if (!positions.length) return [];

  const segments = [];
  let startIndex = 0;

  const addSegment = (endIndex) => {
    const startPosition = positions[startIndex];
    const endPosition = positions[endIndex];
    const startTime = getPositionTime(startPosition);
    const endTime = getPositionTime(endPosition);
    const duration = startTime !== null && endTime !== null ? endTime - startTime : 0;
    const moving = isVehicleMoving(startPosition);
    segments.push({
      startIndex,
      endIndex,
      startTime,
      endTime,
      duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
      state: moving
        ? 'running'
        : duration >= STANDBY_THRESHOLD_MS
          ? getStationaryState(endPosition)
          : 'stopped',
    });
  };

  for (let index = 1; index < positions.length; index += 1) {
    if (isVehicleMoving(positions[index]) !== isVehicleMoving(positions[startIndex])) {
      addSegment(index - 1);
      startIndex = index;
    }
  }
  addSegment(positions.length - 1);

  return segments;
};
