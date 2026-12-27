import {
  hasOpeningTime,
  openingPrice,
  standingRegionKey,
  standingVersionKey,
  type OpeningDefinition,
  type OpeningIntent,
  type OpeningPublicWindow,
  type StandingPreferences,
} from '@rezics/openings';
import { eligibleOpeningActivities } from '@rezics/openings/planner';
import { publicWindow } from '../projection.ts';
import type { Venue } from '../store.ts';

export function venueIntent(p: StandingPreferences, activityIds: string[]): OpeningIntent {
  const { seats, ceiling, bid, noticeHours, from, until } = p;
  return {
    activityIds,
    seats,
    ceiling,
    ...(bid !== undefined ? { bid } : {}),
    noticeHours,
    ...(from !== undefined ? { from } : {}),
    ...(until !== undefined ? { until } : {}),
  };
}

export type Supply = { activityIds: string[]; windows: OpeningPublicWindow[] };

// Use the published definition to decide whether the venue is waiting for dates.
// The locked move supplies a second projection with unavailable choices removed.
export function matchingOffer(
  p: StandingPreferences,
  { definition, current_round: round }: Pick<Venue, 'definition' | 'current_round'>,
  now: number,
  available: OpeningDefinition = definition,
): Supply | undefined {
  if (
    !definition.region ||
    standingRegionKey(definition.region) !== standingRegionKey(p.region) ||
    definition.currency !== p.currency ||
    definition.exponent !== p.exponent ||
    !hasOpeningTime(p, now)
  )
    return;
  const version = standingVersionKey(p.experienceVersion);
  const ids = definition.activities
    .filter(
      (a) =>
        a.subjectId === p.subjectId &&
        standingVersionKey(a.version) === version &&
        p.seats <= a.capacity &&
        openingPrice(a, p) !== null,
    )
    .map((a) => a.id);
  if (!ids.length) return;
  if (!definition.windows.length) return { activityIds: ids, windows: [] };

  // A new participant cannot inherit earlier notice or skip an automatic confirmation period.
  const request = { id: p.subjectId, intent: venueIntent(p, ids) };
  const cutoff =
    round?.automatic && !round.windowId && definition.automatic
      ? round.deadline + definition.automatic.confirmHours * 3_600_000
      : undefined;
  const windows = available.windows.flatMap((window) => {
    if (cutoff !== undefined && window.start <= cutoff) return [];
    const activityIds = eligibleOpeningActivities(available, request, window, now);
    return activityIds.length ? [publicWindow({ ...window, activityIds })] : [];
  });
  if (!windows.length) return;
  return { activityIds: [...new Set(windows.flatMap((w) => w.activityIds))], windows };
}
