import type { Pool } from 'pg';
import { pageGeoSubscriptionCandidates, type GeoSubscriptionSelector } from './geo-subscription-candidates.ts';
import type { createGeoSubscriptionDelivery } from './geo-subscription-delivery.ts';
import type { GeoSubscriptionWorkPorts } from './geo-subscription-work.ts';
import type { GeoSubscriptionCondition } from './geo-subscriptions.ts';
import { geoPlaceTransition } from './geo-subscription-transition.ts';

type Input = Omit<Parameters<GeoSubscriptionWorkPorts['sourcePage']>[0], 'after'>;
type Bounds = Parameters<GeoSubscriptionWorkPorts['sourcePage']>[1];

export type GeoOccurrence = Readonly<{
  targetId: string;
  targetKind: 'place' | 'activity';
  versionId: string;
  currentLocationKnown: boolean;
  witness: string;
}>;

type Page<T> = Readonly<{ item: T; next: string | null }>;

export type GeoSubscriptionSourcePorts<Occurrence extends GeoOccurrence = GeoOccurrence> = Readonly<{
  /** Read the exact adopted change. A boundary change can yield more than one target. */
  occurrence(input: Input, cursor: string | null, bounds: Bounds): Promise<Page<Occurrence> | null>;
  /** Enumerate conservative inverse anchors from the before and after versions. */
  selector(
    input: Input,
    occurrence: Occurrence,
    cursor: string | null,
    bounds: Bounds,
  ): Promise<Page<GeoSubscriptionSelector> | null>;
  /** Apply the exact Geo query to both original versions. */
  membership(
    input: Input,
    occurrence: Occurrence,
    condition: GeoSubscriptionCondition,
    deadline: number,
  ): Promise<Readonly<{ before: boolean; after: boolean }> | null>;
}>;

type Cursor = { occurrence: string | null; selector: string | null; candidate: string | null; witness: string | null };
const first: Cursor = { occurrence: null, selector: null, candidate: null, witness: null };

function decode(value: string | null): Cursor {
  if (value === null) return first;
  const tuple: unknown = JSON.parse(value);
  if (
    !Array.isArray(tuple) ||
    tuple.length !== 4 ||
    tuple.some((part: unknown) => part !== null && typeof part !== 'string')
  )
    throw new TypeError('Invalid Geo subscription work cursor');
  return { occurrence: tuple[0], selector: tuple[1], candidate: tuple[2], witness: tuple[3] };
}

function encode(cursor: Cursor): string {
  return JSON.stringify([cursor.occurrence, cursor.selector, cursor.candidate, cursor.witness]);
}

/** Replaying a partially sent page reuses the original notice identity. */
export function createGeoSubscriptionSourcePage<Occurrence extends GeoOccurrence>(deps: {
  pool: Pool;
  sources: GeoSubscriptionSourcePorts<Occurrence>;
  delivery: Pick<ReturnType<typeof createGeoSubscriptionDelivery>, 'deliver'>;
}): GeoSubscriptionWorkPorts['sourcePage'] {
  return async ({ after, ...input }, bounds) => {
    const cursor = decode(after);
    const occurrence = await deps.sources.occurrence(input, cursor.occurrence, bounds);
    if (occurrence === null) return null;
    const nextOccurrence = occurrence.next === null ? null : encode({ ...first, occurrence: occurrence.next });
    // The public activity can change its locations while a publication remains adopted.
    // A producer cursor is only valid for the same exact version set.
    if (cursor.witness !== null && cursor.witness !== occurrence.item.witness) return nextOccurrence;
    const pageCursor = { ...cursor, witness: occurrence.item.witness };
    const scope = await deps.sources.selector(input, occurrence.item, cursor.selector, bounds);
    if (scope === null) return nextOccurrence;
    const { recordedAt } = input.source;
    const page = await pageGeoSubscriptionCandidates(
      deps.pool,
      scope.item,
      cursor.candidate,
      recordedAt,
      bounds.limit,
      bounds.deadline,
    );
    for (const candidate of page.candidates) {
      const { targetId, targetKind, versionId, currentLocationKnown } = occurrence.item;
      if (candidate.condition.kind === 'area' && candidate.condition.areaSubjectId === targetId) continue;
      const membership = await deps.sources.membership(input, occurrence.item, candidate.condition, bounds.deadline);
      if (membership === null) continue;
      const transition =
        targetKind === 'activity'
          ? membership.after
            ? 'published'
            : null
          : geoPlaceTransition(membership.before, membership.after, currentLocationKnown);
      if (transition !== null)
        await deps.delivery.deliver(
          candidate,
          { targetId, targetKind, versionId, transition },
          recordedAt,
          input.source.eventId,
          bounds.deadline,
        );
    }
    if (page.next !== null) return encode({ ...pageCursor, candidate: page.next });
    if (scope.next !== null) return encode({ ...pageCursor, selector: scope.next, candidate: null });
    return nextOccurrence;
  };
}
