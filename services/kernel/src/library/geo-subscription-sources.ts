import type { GeoLocation, GeoWindow, Position } from '@rezics/geo-contract';
import { createHash } from 'node:crypto';
import type { Actor } from '../request/access.ts';
import { geoMaximumRadiusBoxes, geoRadiusCenterCells } from './geo-subscription-candidates.ts';
import type { GeoSubscriptionTransition } from './geo-subscription-delivery.ts';
import type { GeoOccurrence, GeoSubscriptionSourcePorts } from './geo-subscription-reconcile.ts';
import type { GeoSubscriptionCondition } from './geo-subscriptions.ts';

export type GeoSubscriptionData = Readonly<{
  /** Read an immutable public-floor adoption whose recorded source remains permitted. */
  readPlaceVersion(
    subjectId: string,
    adoptionId: string,
    deadline: number,
  ): Promise<{ location: GeoLocation | null } | null>;
  requireCurrentPlace(location: GeoLocation, deadline: number): Promise<boolean>;
  readArea(id: string, viewer: Actor | null, deadline: number): Promise<GeoLocation | null>;
  /** Resolve current public and viewer-disclosable selections. */
  readLocations(ids: readonly string[], viewer: Actor | null, deadline: number): Promise<readonly GeoLocation[]>;
  /** Seek one current administrative boundary covering the source point. */
  containingAreas(
    point: Position,
    cursor: string | null,
    deadline: number,
  ): Promise<{ id: string; next: string | null } | null>;
  /** Use the same spatial predicate as an ordinary Geo query. */
  matches(window: GeoWindow, location: GeoLocation, deadline: number): Promise<boolean>;
  readActivityPlaces(
    subjectId: string,
    versionId: string,
    viewer: Actor | null,
    deadline: number,
  ): Promise<readonly string[] | null>;
}>;

type Occurrence = GeoOccurrence & { before: readonly GeoLocation[]; after: readonly GeoLocation[] };

function points(locations: readonly GeoLocation[]): Position[] {
  return locations.flatMap(({ geometry }) => (geometry.type === 'Point' ? [geometry.coordinates] : []));
}

function locationWitness(locations: readonly GeoLocation[]): string {
  const pins = locations.map(({ subjectId, versionId }) => [subjectId, versionId]);
  return createHash('sha256').update(JSON.stringify(pins)).digest('base64url');
}

export function createGeoSubscriptionSources(data: GeoSubscriptionData) {
  async function resolveWindow(
    condition: GeoSubscriptionCondition,
    viewer: Actor | null,
    deadline: number,
  ): Promise<{ window: GeoWindow; areaVersion: string | null } | null> {
    if (condition.kind === 'radius')
      return { window: { ...condition, center: [...condition.center] }, areaVersion: null };
    const location = await data.readArea(condition.areaSubjectId, viewer, deadline);
    if (!location || (location.geometry.type !== 'Polygon' && location.geometry.type !== 'MultiPolygon')) return null;
    return { window: { kind: 'intersects', geometry: location.geometry }, areaVersion: location.versionId };
  }

  async function match(window: GeoWindow, locations: readonly GeoLocation[], deadline: number): Promise<boolean> {
    for (const location of locations) {
      if (await data.matches(window, location, deadline)) return true;
    }
    return false;
  }

  const sources: GeoSubscriptionSourcePorts<Occurrence> = {
    async occurrence(input, cursor, { deadline }) {
      if (cursor !== null || !input.afterVersionId) return null;
      const { targetId, afterVersionId, beforeVersionId } = input;
      if (input.kind === 'activity') {
        const placeIds = await data.readActivityPlaces(targetId, afterVersionId, null, deadline);
        if (placeIds === null) return null;
        const after = (await data.readLocations([targetId, ...placeIds], null, deadline)).filter(
          ({ geometry }) => geometry.type === 'Point',
        );
        if (after.length === 0) return null;
        return {
          item: {
            targetId,
            versionId: afterVersionId,
            targetKind: 'activity',
            currentLocationKnown: true,
            witness: locationWitness(after),
            before: [],
            after,
          },
          next: null,
        };
      }
      const after = (await data.readPlaceVersion(targetId, afterVersionId, deadline))?.location;
      if (after?.geometry.type !== 'Point' || !(await data.requireCurrentPlace(after, deadline))) return null;
      const previous = beforeVersionId ? await data.readPlaceVersion(targetId, beforeVersionId, deadline) : null;
      if (beforeVersionId && previous === null) return null;
      const before = previous?.location ?? null;
      return {
        item: {
          targetId,
          versionId: after.versionId,
          targetKind: 'place',
          currentLocationKnown: true,
          witness: locationWitness(before ? [before, after] : [after]),
          before: before === null ? [] : [before],
          after: [after],
        },
        next: null,
      };
    },

    async selector(_input, occurrence, cursor, { deadline }) {
      const candidates = points([...occurrence.before, ...occurrence.after]);
      const state = cursor === null ? ['radius', 0, null] : JSON.parse(cursor);
      const [kind, index, areaCursor] = state as ['radius' | 'area', number, string | null];
      if (kind === 'radius') {
        const cells = geoRadiusCenterCells(candidates.flatMap(geoMaximumRadiusBoxes));
        const cell = cells[index];
        if (cell === undefined) return null;
        const next = index + 1 < cells.length ? ['radius', index + 1, null] : ['area', 0, null];
        return { item: { kind: 'radius', cell }, next: JSON.stringify(next) };
      }

      for (let current = index; current < candidates.length; current++) {
        const result = await data.containingAreas(
          candidates[current]!,
          current === index ? areaCursor : null,
          deadline,
        );
        if (!result) continue;
        const next = result.next ? ['area', current, result.next] : ['area', current + 1, null];
        return { item: { kind: 'area', areaSubjectId: result.id }, next: JSON.stringify(next) };
      }
      return null;
    },

    async membership(_input, occurrence, condition, deadline) {
      const resolved = await resolveWindow(condition, null, deadline);
      return (
        resolved && {
          before: await match(resolved.window, occurrence.before, deadline),
          after: await match(resolved.window, occurrence.after, deadline),
        }
      );
    },
  };

  async function discloseTarget(
    condition: GeoSubscriptionCondition,
    change: GeoSubscriptionTransition,
    viewer: Actor | null,
    deadline: number,
  ) {
    const resolved = await resolveWindow(condition, viewer, deadline);
    if (!resolved) return null;
    const { targetId, versionId, transition, targetKind } = change;
    const placeIds = targetKind === 'place' ? [] : await data.readActivityPlaces(targetId, versionId, viewer, deadline);
    if (placeIds === null) return null;
    const locations = await data.readLocations([targetId, ...placeIds], viewer, deadline);
    if (targetKind === 'place' && locations[0]?.versionId !== versionId) return null;
    const member = await match(
      resolved.window,
      locations.filter(({ geometry }) => geometry.type === 'Point'),
      deadline,
    );
    if (member !== (transition !== 'left')) return null;
    if (targetKind === 'activity') {
      const latest = await data.readActivityPlaces(targetId, versionId, viewer, deadline);
      if (latest === null || latest.length !== placeIds.length || latest.some((id, i) => id !== placeIds[i]))
        return null;
      const reselected = await data.readLocations([targetId, ...placeIds], viewer, deadline);
      if (locationWitness(reselected) !== locationWitness(locations)) return null;
    } else {
      const [current] = await data.readLocations([targetId], viewer, deadline);
      if (current?.versionId !== versionId) return null;
    }
    if (condition.kind === 'area') {
      const area = await data.readArea(condition.areaSubjectId, viewer, deadline);
      if (area?.versionId !== resolved.areaVersion) return null;
    }
    return { kind: 'subject' as const, id: targetId };
  }

  return { sources, discloseTarget, resolveWindow };
}
