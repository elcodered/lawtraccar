import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONNECTION_GRACE_PERIOD_MS,
  getDeviceActivityState,
  getDeviceConnectionStatus,
} from './vehicleState.js';

const receivedAt = Date.parse('2026-12-16T14:00:00Z');
const device = { status: 'offline', lastUpdate: new Date(receivedAt).toISOString() };
const running = { speed: 5, attributes: { motion: true } };
const parked = { speed: 0, attributes: { motion: false, power: 12.5 } };
const standby = { speed: 0, attributes: { motion: false, power: 14 } };

test('brief disconnects preserve each reported vehicle activity', () => {
  for (const status of ['offline', 'unknown']) {
    for (const [position, expected] of [
      [running, 'running'],
      [parked, 'parked'],
      [standby, 'standby'],
    ]) {
      assert.equal(
        getDeviceActivityState({ ...device, status }, position, receivedAt + 1000),
        expected,
      );
      assert.equal(
        getDeviceActivityState({ ...device, status }, position, receivedAt + 119999),
        expected,
      );
    }
  }
});

test('activity expires exactly two minutes after the last communication', () => {
  assert.equal(CONNECTION_GRACE_PERIOD_MS, 120000);
  for (const position of [running, parked, standby]) {
    assert.equal(getDeviceActivityState(device, position, receivedAt + 120000), null);
    assert.equal(getDeviceActivityState(device, position, receivedAt + 300000), null);
  }
});

test('a new message renews the grace period and reflects new activity', () => {
  const now = receivedAt + 150000;
  assert.equal(getDeviceActivityState(device, running, now), null);
  const refreshed = { ...device, lastUpdate: new Date(now - 1000).toISOString() };
  assert.equal(getDeviceActivityState(refreshed, parked, now), 'parked');
  assert.equal(getDeviceActivityState(refreshed, running, now + 119000), null);
});

test('recently reporting online devices retain their activity', () => {
  const online = { ...device, status: 'online' };
  assert.equal(getDeviceActivityState(online, running, receivedAt + 1000), 'running');
  assert.equal(getDeviceActivityState(online, parked, receivedAt + 1000), 'parked');
  assert.equal(getDeviceActivityState(online, undefined, receivedAt), 'standby');
  assert.equal(getDeviceActivityState(online, running, receivedAt + 120000), null);
});

test('disconnected devices without a position or trustworthy timestamp cannot imply activity', () => {
  assert.equal(getDeviceActivityState(device, undefined, receivedAt + 1000), null);
  for (const lastUpdate of [
    null,
    undefined,
    '',
    'invalid',
    new Date(receivedAt + 10000).toISOString(),
  ]) {
    assert.equal(getDeviceActivityState({ ...device, lastUpdate }, running, receivedAt), null);
  }
});

test('a fresh message ahead of the display tick does not briefly flash offline', () => {
  const refreshed = { ...device, lastUpdate: new Date(receivedAt + 1000).toISOString() };
  assert.equal(getDeviceActivityState(refreshed, running, receivedAt), 'running');
});

test('counts and filters classify all recent activity as online regardless of socket status', () => {
  for (const status of ['online', 'offline', 'unknown']) {
    const reported = { ...device, status };
    assert.equal(getDeviceConnectionStatus(reported, receivedAt + 1000), 'online');
    assert.equal(getDeviceConnectionStatus(reported, receivedAt + 119999), 'online');
    assert.equal(getDeviceConnectionStatus(reported, receivedAt + 120000), 'offline');
    assert.equal(getDeviceConnectionStatus(reported, receivedAt + 300000), 'offline');
    for (const position of [running, parked, standby]) {
      assert.notEqual(getDeviceActivityState(reported, position, receivedAt + 1000), null);
      assert.equal(getDeviceActivityState(reported, position, receivedAt + 120000), null);
    }
  }
});

test('a new report restores online status after the device has expired', () => {
  const now = receivedAt + 180000;
  assert.equal(getDeviceConnectionStatus(device, now), 'offline');
  assert.equal(
    getDeviceConnectionStatus({ ...device, lastUpdate: new Date(now).toISOString() }, now),
    'online',
  );
});

test('unavailable timestamps do not manufacture an online count', () => {
  for (const lastUpdate of [null, undefined, '', 'invalid']) {
    assert.equal(
      getDeviceConnectionStatus({ status: 'unknown', lastUpdate }, receivedAt),
      'unknown',
    );
    assert.equal(
      getDeviceConnectionStatus({ status: 'online', lastUpdate }, receivedAt),
      'unknown',
    );
    assert.equal(
      getDeviceConnectionStatus({ status: 'offline', lastUpdate }, receivedAt),
      'offline',
    );
  }
});
