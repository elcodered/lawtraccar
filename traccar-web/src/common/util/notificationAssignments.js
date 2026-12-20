export const getNotificationAssignmentStatus = (assignment, notification) => {
  if (notification?.always) return 'all';
  if (assignment?.direct) return 'direct';
  if (assignment?.inherited) return 'group';
  return 'none';
};

export const planNotificationChanges = (deviceIds, assignments, notification, action) => {
  const changes = [];
  let skipped = 0;
  deviceIds.forEach((deviceId) => {
    const assignment = assignments[deviceId];
    if (!assignment || notification?.always) {
      skipped += 1;
    } else if (action === 'assign') {
      if (assignment.direct || assignment.inherited) {
        skipped += 1;
      } else {
        changes.push({ deviceId, notificationId: notification.id });
      }
    } else if (action === 'remove' && assignment.direct) {
      changes.push({ deviceId, notificationId: notification.id });
    } else {
      skipped += 1;
    }
  });
  return { changes, skipped };
};
