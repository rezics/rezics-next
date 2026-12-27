import { expect, test } from 'bun:test';
import { isStandingPreferences, type OpeningDefinition, type StandingPreferences } from '@rezics/openings';
import { matchingOffer, venueIntent } from '../../src/openings/standing/matching.ts';

const hour = 3_600_000;
const now = Date.UTC(2027, 10, 1);
const saved: StandingPreferences = {
  subjectId: crypto.randomUUID(),
  experienceVersion: '35 mm',
  region: 'Shanghai',
  timezone: 'Asia/Shanghai',
  currency: 'CNY',
  exponent: 2,
  seats: 3,
  ceiling: 14500,
  noticeHours: 12,
  until: now + 96 * hour,
};
const activity = {
  id: crypto.randomUUID(),
  subjectId: saved.subjectId,
  version: saved.experienceVersion,
  title: 'Nightfall',
  room: 'Screen 1',
  capacity: 80,
  min: 35,
  cost: 0,
  price: 12000,
  requirements: [],
};
const definition: OpeningDefinition = {
  venue: 'Riverside',
  title: 'Late show',
  region: saved.region,
  timezone: saved.timezone,
  currency: saved.currency,
  exponent: saved.exponent,
  description: '',
  activities: [activity],
  resources: [],
  windows: [],
};
const venue = { definition, current_round: null };
const window = {
  id: crypto.randomUUID(),
  activityIds: [activity.id],
  available: true,
  start: now + 48 * hour,
  end: now + 50 * hour,
  cost: 0,
};

test('only a venue without published dates can accept a move with no eligible date', () => {
  expect(matchingOffer(saved, venue, now)).toEqual({ activityIds: [activity.id], windows: [] });
  expect(matchingOffer(saved, venue, saved.until! - 12 * hour)).toBeUndefined();

  const listed = { ...venue, definition: { ...definition, windows: [window] } };
  expect(matchingOffer(saved, listed, now)?.windows.map((w) => w.id)).toEqual([window.id]);
  expect(matchingOffer({ ...saved, until: window.end - 1 }, listed, now)).toBeUndefined();
  expect(matchingOffer(saved, listed, now, definition)).toBeUndefined();
  expect(
    matchingOffer(saved, listed, now, { ...definition, windows: [{ ...window, available: false }] }),
  ).toBeUndefined();
});

test('the exact bid restricts both kinds of supply and survives a move independently of the ceiling', () => {
  const p = { ...saved, bid: 13000 };
  const costly = { ...activity, id: crypto.randomUUID(), price: 13001 };
  const small = { ...activity, id: crypto.randomUUID(), min: 2, capacity: 2 };
  const pool = { ...definition, activities: [activity, costly, small] };
  const available = { ...venue, definition: pool };
  expect(matchingOffer(saved, available, now)?.activityIds).toEqual([activity.id, costly.id]);
  expect(matchingOffer(p, available, now)?.activityIds).toEqual([activity.id]);
  expect(isStandingPreferences(p)).toBe(true);
  expect(isStandingPreferences({ ...p, bid: p.ceiling + 1 })).toBe(false);
  expect(venueIntent(p, [activity.id])).toMatchObject({ bid: 13000, ceiling: 14500, seats: 3 });
  expect(venueIntent(saved, [activity.id])).not.toHaveProperty('bid');
  const shared = { ...window, activityIds: pool.activities.map((a) => a.id) };
  const listed = { ...venue, definition: { ...pool, windows: [shared] } };
  expect(matchingOffer(p, listed, now)?.windows[0]?.activityIds).toEqual([activity.id]);
  expect(matchingOffer({ ...p, bid: 0 }, listed, now)).toBeUndefined();
});
