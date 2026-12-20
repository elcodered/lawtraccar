import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getNotificationAssignmentStatus,
  planNotificationChanges,
} from './notificationAssignments.js';

const notification = { id: 9, type: 'outOfRoute', always: false };
const assignments = {
  1: { direct: false, inherited: false, geofenceAssigned: true },
  2: { direct: true, inherited: false, geofenceAssigned: true },
  3: { direct: false, inherited: true, geofenceAssigned: true },
  4: { direct: false, inherited: false, geofenceAssigned: false },
  5: { direct: true, inherited: true, geofenceAssigned: true },
};

test('bulk assign skips linked devices and can prepare devices awaiting a route geofence', () => {
  assert.deepEqual(planNotificationChanges([1, 2, 3, 4], assignments, notification, 'assign'), {
    changes: [
      { deviceId: 1, notificationId: 9 },
      { deviceId: 4, notificationId: 9 },
    ],
    skipped: 2,
  });
});

test('bulk removal only removes direct links and leaves inherited coverage', () => {
  assert.deepEqual(planNotificationChanges([1, 2, 3, 5], assignments, notification, 'remove'), {
    changes: [
      { deviceId: 2, notificationId: 9 },
      { deviceId: 5, notificationId: 9 },
    ],
    skipped: 2,
  });
  assert.equal(getNotificationAssignmentStatus(assignments[5], notification), 'direct');
  assert.equal(
    getNotificationAssignmentStatus({ ...assignments[5], direct: false }, notification),
    'group',
  );
  assert.equal(
    getNotificationAssignmentStatus(assignments[1], { ...notification, always: true }),
    'all',
  );
});
