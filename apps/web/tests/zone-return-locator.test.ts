import { expect, test } from 'bun:test';
import { zoneVisitReturn } from '../src/zones/visit';

const zone = '/en/zones/0192f3a0-6c1e-7b2a-9d4e-000000000040';

test('return locators do not turn malformed or rewritten paths into another admitted Zone page', () => {
  for (const path of ['/%ZZ', '/guide%2Fhistory', '/guide/../other', '/guide/%2e%2e/other', '/guide/']) {
    expect(zoneVisitReturn(zone + path, 'en')).toBeUndefined();
  }
});

test('returns the same Zone home or nested configured route with its valid continuation', () => {
  expect(zoneVisitReturn(zone, 'en')).toBe(zone);
  expect(zoneVisitReturn(zone + '/guide/history?cursor=next-2', 'en')).toBe(zone + '/guide/history?cursor=next-2');
});
