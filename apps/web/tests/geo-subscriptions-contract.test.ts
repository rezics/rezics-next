import { expect, test } from 'bun:test';
import * as v from 'valibot';
import {
  geoSubscriptionCommand,
  geoSubscriptionCondition,
  geoSubscriptionList,
  parseGeoSubscriptionId,
} from '../src/geo-subscriptions/contract';

const id = '019a3d98-0d00-7b1f-80ea-010203040506';
const area = { kind: 'area', areaSubjectId: id } as const;
const radius = { kind: 'radius', center: [121.5654, 25.033], radiusMeters: 2000 };

test('geo subscription transport admits fixed matcher inputs and rejects invalid prefill and radius', () => {
  expect(parseGeoSubscriptionId(id)).toBe(id);
  expect(parseGeoSubscriptionId(['duplicate', id])).toBeUndefined();
  expect(v.parse(geoSubscriptionCondition, area)).toEqual(area);
  expect(v.parse(geoSubscriptionCondition, radius)).toEqual(radius);
  for (const invalid of [
    { ...radius, center: [25, 121] },
    { ...radius, trackDevice: true },
    { ...radius, radiusMeters: 100_001 },
    { ...area, areaSubjectId: '/subjects/invalid' },
  ]) {
    expect(v.safeParse(geoSubscriptionCondition, invalid).success).toBe(false);
  }
});

test('geo subscription transport preserves exact observed revision and enforces a bounded inventory', () => {
  const observed = {
    id,
    condition: area,
    state: 'active',
    revision: 4,
    createdAt: '2026-12-02T03:14:15.000001Z',
    updatedAt: '2026-12-02T03:14:15.000001Z',
    enrolledAt: '2026-12-02T03:14:15.000001Z',
  };
  expect(v.parse(geoSubscriptionList, { subscriptions: [observed] }).subscriptions).toEqual([observed]);
  expect(v.safeParse(geoSubscriptionList, { subscriptions: Array(21).fill(observed) }).success).toBe(false);
  expect(v.parse(geoSubscriptionCommand, { kind: 'state', id, expectedRevision: 4, state: 'paused' })).toEqual({
    kind: 'state',
    id,
    expectedRevision: 4,
    state: 'paused',
  });
  expect(v.safeParse(geoSubscriptionCommand, { kind: 'delete', id }).success).toBe(false);
});
