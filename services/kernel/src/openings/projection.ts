import type {
  OpeningActivity,
  OpeningPublicActivity,
  OpeningPublicWindow,
  OpeningCard,
  OpeningAttempt,
  OpeningWindow,
  OpeningPlanSummary,
} from '@rezics/openings';
import type { Venue } from './store.ts';

export function publicActivity(activity: OpeningActivity): OpeningPublicActivity {
  const { id, title, version, room, subjectId, min, capacity, price } = activity;
  return { id, title, version, room, min, capacity, price, ...(subjectId ? { subjectId } : {}) };
}

export function publicWindow(window: OpeningWindow): OpeningPublicWindow {
  const { id, start, end, available, activityIds } = window;
  return { id, start, end, available, activityIds };
}

export function card(head: Venue, accountId: string, requested: boolean, booked: boolean): OpeningCard {
  const { id, version, owner_id, listed, definition, current_round, retired } = head;
  const { title, venue, timezone, currency, exponent, activities } = definition;
  return {
    id,
    version,
    title,
    venue,
    timezone,
    currency,
    exponent,
    ...(definition.region ? { region: definition.region } : {}),
    visibility: listed ? 'listed' : 'unlisted',
    owned: owner_id === accountId,
    requested,
    booked,
    activities: activities.map(publicActivity),
    phase: retired ? 'retired' : current_round?.windowId ? 'confirm' : current_round ? 'poll' : 'pool',
  };
}

export function snapshot(
  head: Venue,
  createdAt: number,
  status: 'released' | 'booked',
  plan?: OpeningPlanSummary,
): OpeningAttempt {
  const { title, venue, timezone, currency, exponent, activities, windows } = head.definition;
  const { roundId, windowId, activityIds } = head.current_round!;
  const window = windows.find((w) => w.id === windowId);
  return {
    roundId,
    status,
    title,
    venue,
    timezone,
    currency,
    exponent,
    createdAt,
    activities: activities.filter((a) => !activityIds || activityIds.includes(a.id)).map(publicActivity),
    ...(window ? { window: publicWindow({ ...window, activityIds: activityIds ?? window.activityIds }) } : {}),
    ...(plan ? { plan } : {}),
  };
}
