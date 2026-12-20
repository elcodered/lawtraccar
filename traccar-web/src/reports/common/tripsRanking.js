export const getRankingDeviceIds = (deviceIds, groupIds, devices, groups) => {
  if (deviceIds.length) {
    return deviceIds;
  }

  const selectedGroups = new Set(groupIds);
  const deviceInSelectedGroup = (device) => {
    let { groupId } = device;
    while (groupId) {
      if (selectedGroups.has(groupId)) {
        return true;
      }
      groupId = groups[groupId]?.groupId || 0;
    }
    return false;
  };

  return Object.values(devices)
    .filter((device) => !groupIds.length || deviceInSelectedGroup(device))
    .map((device) => device.id);
};

export const rankTripsByDistance = (items, devices, scopeDeviceIds) => {
  const totals = new Map();

  scopeDeviceIds.forEach((deviceId) => {
    totals.set(deviceId, {
      deviceId,
      name: devices[deviceId]?.name || String(deviceId),
      distance: 0,
      trips: 0,
    });
  });

  items.forEach((item) => {
    if (!totals.has(item.deviceId)) {
      totals.set(item.deviceId, {
        deviceId: item.deviceId,
        name: devices[item.deviceId]?.name || String(item.deviceId),
        distance: 0,
        trips: 0,
      });
    }

    const entry = totals.get(item.deviceId);
    const distance = Number(item.distance);
    const trips = Number(item.trips);
    entry.trips += Number.isFinite(trips) && trips >= 0 ? trips : 1;
    if (Number.isFinite(distance) && distance > 0) {
      entry.distance += distance;
    }
  });

  return [...totals.values()]
    .sort(
      (first, second) => second.distance - first.distance || first.name.localeCompare(second.name),
    )
    .map((item, index) => ({ ...item, rank: index + 1 }));
};
