import fetchOrThrow from './fetchOrThrow';

export const emptyGeofenceAssignment = {
  directIds: [],
  inherited: [],
};

export const loadGeofenceAssignments = async (deviceIds, signal) => {
  const deviceLinks = await Promise.all(
    deviceIds.map(async (deviceId) => {
      const response = await fetchOrThrow(
        `/api/geofences?deviceId=${deviceId}&includeGroups=true&idsOnly=true`,
        { signal },
      );
      return [deviceId, await response.json()];
    }),
  );

  return Object.fromEntries(
    deviceLinks.map(([deviceId, geofences]) => [
      deviceId,
      {
        directIds: geofences.map((geofence) => geofence.id),
        inherited: [],
      },
    ]),
  );
};

export const getAssignedGeofenceIds = (assignment) => [
  ...(assignment?.directIds || []),
  ...(assignment?.inherited || []).map((item) => item.geofenceId),
];

export const getGeofenceCompliance = (position, assignment) => {
  const assignedIds = getAssignedGeofenceIds(assignment);
  if (!assignedIds.length) {
    return 'unmonitored';
  }
  if (!position) {
    return 'unknown';
  }
  const currentIds = new Set((position.geofenceIds || []).map(Number));
  return assignedIds.some((id) => currentIds.has(Number(id))) ? 'onRoute' : 'outOfRoute';
};
