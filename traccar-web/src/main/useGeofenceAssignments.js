import { useState } from 'react';
import { useSelector } from 'react-redux';
import { useAsyncTask } from '../reactHelper';
import { loadGeofenceAssignments } from '../common/util/geofenceAssignments';

const useGeofenceAssignments = () => {
  const deviceIdsKey = useSelector((state) =>
    Object.keys(state.devices.items)
      .map(Number)
      .sort((first, second) => first - second)
      .join(','),
  );
  const [assignments, setAssignments] = useState({});

  useAsyncTask(
    async ({ signal }) => {
      const deviceIds = deviceIdsKey ? deviceIdsKey.split(',').map(Number) : [];
      if (!deviceIds.length) {
        setAssignments({});
        return;
      }
      setAssignments(await loadGeofenceAssignments(deviceIds, signal));
    },
    [deviceIdsKey],
  );

  return assignments;
};

export default useGeofenceAssignments;
