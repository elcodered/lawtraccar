import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getDeviceConnectionStatus } from '../common/util/vehicleState';

const calculateStatuses = (devices) => {
  const now = Date.now();
  return Object.fromEntries(
    Object.values(devices).map((device) => [device.id, getDeviceConnectionStatus(device, now)]),
  );
};

export default () => {
  const devices = useSelector((state) => state.devices.items);
  const [statuses, setStatuses] = useState(() => calculateStatuses(devices));

  useEffect(() => {
    const refresh = () => {
      const next = calculateStatuses(devices);
      // Re-render map filters only when membership changes, not on every clock tick.
      setStatuses((previous) =>
        Object.keys(previous).length === Object.keys(next).length &&
        Object.entries(next).every(([id, status]) => previous[id] === status)
          ? previous
          : next,
      );
    };
    refresh();
    const interval = setInterval(refresh, 1000);
    return () => clearInterval(interval);
  }, [devices]);

  return statuses;
};
