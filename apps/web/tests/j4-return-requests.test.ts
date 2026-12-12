import { expect, test } from 'bun:test';
import { browserComplete, currentOwner, ReturnRequests, withinReturn } from './native/j4-return-requests.ts';

test('late server responses remain with the request that paid for them', () => {
  const meter = new ReturnRequests<object>();
  const earlier = {};
  const pending = {};
  for (const kind of ['admissions', 'bodies'] as const) {
    const request = {};
    meter.begin(request, kind);
    meter.finish(request, false);
  }
  meter.begin(pending, 'positions');
  meter.active = meter.follow;
  meter.finish(earlier, false);
  expect(meter.outsideFinished).toBe(1);
  expect(meter.entry.finished).toBe(2);
  expect(meter.unsettled).toBe(1);
  expect(browserComplete(meter.entry)).toBe(false);
  const later = {};
  meter.begin(later, 'admissions');
  meter.finish(pending, false);
  expect(browserComplete(meter.entry)).toBe(true);
  expect(meter.follow.finished).toBe(0);
  meter.reject(later);
  meter.finish(later, true);
  expect(meter.follow.failed).toBe(1);
  expect(meter.follow.rejected).toBe(1);
  expect(browserComplete(meter.follow)).toBe(false);
  expect(meter.unsettled).toBe(0);
});

test('a successful status alone cannot identify a private viewer or explain a restored paragraph', () => {
  expect(currentOwner(undefined, 'reader')).toBe(false);
  expect(currentOwner({ authenticated: false, actorId: 'reader' }, 'reader')).toBe(false);
  expect(currentOwner({ authenticated: true, actorId: 'other' }, 'reader')).toBe(false);
  expect(currentOwner({ authenticated: true, actorId: 'reader' }, 'reader')).toBe(true);
  expect(withinReturn(undefined, 300)).toBe(false);
  expect(withinReturn({ begin: 100, end: 200 }, null)).toBe(false);
  expect(withinReturn({ begin: 100, end: 200 }, 198)).toBe(false);
  expect(withinReturn({ begin: 100, end: 200 }, 201)).toBe(true);
});
