import assert from 'node:assert/strict';
import test from 'node:test';
import { getRouteClearance } from './routeClearance.js';

const position = (latitude, longitude) => ({ latitude, longitude, valid: true });
const geofence = (id, area, attributes = {}) => ({ id, name: `Route ${id}`, area, attributes });

test('line clearance uses the configured route width', () => {
  const route = geofence(1, 'LINESTRING (-0.01 0, 0.01 0)', { polylineDistance: 25 });
  const inside = getRouteClearance(position(0, 0.0001), [1], { 1: route });
  const outside = getRouteClearance(position(0, 0.0004), [1], { 1: route });

  assert.equal(inside.inside, true);
  assert.ok(inside.meters > 13 && inside.meters < 15);
  assert.equal(outside.inside, false);
  assert.ok(outside.meters > 19 && outside.meters < 21);
  assert.ok(inside.boundary[1] > 0.0002);
});

test('multiple line branches use the closest branch', () => {
  const route = geofence(1, 'MULTILINESTRING ((-0.01 0, 0.01 0), (-0.01 0.01, 0.01 0.01))');
  const result = getRouteClearance(position(0, 0.0101), [1], { 1: route });

  assert.equal(result.inside, true);
  assert.ok(result.meters > 13 && result.meters < 15);
});

test('polygon and circle report distance to their boundary', () => {
  const polygon = geofence(
    1,
    'POLYGON ((-0.001 -0.001, -0.001 0.001, 0.001 0.001, 0.001 -0.001, -0.001 -0.001))',
  );
  const circle = geofence(2, 'CIRCLE (0 0, 50)');

  const polygonInside = getRouteClearance(position(0, 0), [1], { 1: polygon });
  const polygonOutside = getRouteClearance(position(0, 0.002), [1], { 1: polygon });
  const circleInside = getRouteClearance(position(0, 0), [2], { 2: circle });

  assert.equal(polygonInside.inside, true);
  assert.ok(polygonInside.meters > 110 && polygonInside.meters < 112);
  assert.equal(polygonOutside.inside, false);
  assert.ok(polygonOutside.meters > 110 && polygonOutside.meters < 112);
  assert.equal(circleInside.inside, true);
  assert.equal(circleInside.meters, 50);
});

test('assigned routes choose the most protective boundary when inside', () => {
  const narrow = geofence(1, 'LINESTRING (-0.01 0, 0.01 0)', { polylineDistance: 25 });
  const wide = geofence(2, 'LINESTRING (-0.01 0, 0.01 0)', { polylineDistance: 50 });
  const result = getRouteClearance(position(0, 0), [1, 2], { 1: narrow, 2: wide });

  assert.equal(result.geofenceId, 2);
  assert.equal(result.meters, 50);
});
