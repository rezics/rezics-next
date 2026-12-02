import { GEO_RADIUS_LIMIT_METERS, type GeoLocation } from '@rezics/geo-contract';
import type { Pool } from 'pg';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { parseDelegationReference } from '../access/delegation-read.ts';
import { admitGroup, PlatformClosedError } from '../access/gates/admission.ts';
import { GLOBAL_CONTEXT, readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import type { KernelClock } from '../clock.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createGeoSubscriptionDelivery } from '../library/geo-subscription-delivery.ts';
import { createGeoSubscriptionSourcePage } from '../library/geo-subscription-reconcile.ts';
import { createGeoSubscriptionSources, type GeoSubscriptionData } from '../library/geo-subscription-sources.ts';
import { createGeoSubscriptionCommands, type GeoSubscriptionCondition } from '../library/geo-subscriptions.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';

const READ_GATE = 'geo_read';
const READ_ACTION = 'geo:read';
const CHANGE_ACTION = 'geo:subscribe';
const publicViewer: Actor = { kind: 'anonymous' };

type LocationKey = Pick<GeoLocation, 'subjectId' | 'versionId'>;

export type GeoSubscriptionDependencies = Readonly<{
  pool: Pool;
  access: () => Access;
  routeKey: Uint8Array;
  clock: KernelClock;
  readLocations(ids: readonly string[], deadline: number): Promise<readonly GeoLocation[]>;
  readSelection(actor: Actor, locations: readonly LocationKey[], deadline: number): Promise<ReadonlySet<string>>;
  readPlaceVersion: GeoSubscriptionData['readPlaceVersion'];
  containingAreas: GeoSubscriptionData['containingAreas'];
  matches: GeoSubscriptionData['matches'];
  readActivityPlaces: GeoSubscriptionData['readActivityPlaces'];
}>;

export function normalizeGeoSubscriptionCondition(value: unknown): GeoSubscriptionCondition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ProblemError('invalid_request');
  const condition = value as Record<string, unknown>;
  if (
    condition.kind === 'area' &&
    Object.keys(condition).length === 2 &&
    typeof condition.areaSubjectId === 'string' &&
    routeOf(condition.areaSubjectId) !== null
  )
    return { kind: 'area', areaSubjectId: condition.areaSubjectId.toLowerCase() };

  const { center, radiusMeters } = condition;
  if (
    condition.kind === 'radius' &&
    Object.keys(condition).length === 3 &&
    Array.isArray(center) &&
    center.length === 2 &&
    center.every((value) => typeof value === 'number' && Number.isFinite(value)) &&
    Math.abs(center[0]) <= 180 &&
    Math.abs(center[1]) <= 90 &&
    typeof radiusMeters === 'number' &&
    Number.isFinite(radiusMeters) &&
    radiusMeters >= 1 &&
    radiusMeters <= GEO_RADIUS_LIMIT_METERS
  ) {
    const [longitude, latitude] = center;
    return { kind: 'radius', center: [longitude === 180 ? -180 : longitude || 0, latitude || 0], radiusMeters };
  }
  throw new ProblemError('invalid_request');
}

/** Direct grant has one canonical Global Context owner and one exact temporal row. */
async function lockGeoGrant(client: AccessClient, accountId: string, occurredAt?: string): Promise<boolean> {
  const result = await client.query(
    `WITH current_grant AS MATERIALIZED (
      SELECT valid FROM access.resource_grant
      WHERE route=$1 AND resource_id=$2 AND action=$3 AND subject_kind='identity'
        AND subject_id=$4 AND subject_role='' AND valid@>statement_timestamp()
        AND ($5::timestamptz IS NULL OR valid@>$5::timestamptz) FOR SHARE
    ) SELECT 1 FROM current_grant WHERE valid@>clock_timestamp()`,
    [GLOBAL_CONTEXT.route, GLOBAL_CONTEXT.id, `gate:${READ_GATE}`, accountId, occurredAt ?? null],
  );
  return result.rowCount === 1;
}

async function requireGrantHomes(client: AccessClient, accountId: string): Promise<void> {
  const route = routeOf(accountId);
  if (route === null) throw new PlatformClosedError();
  const account = await readPartition(client, partitionOf(route));
  const global = await readPartition(client, partitionOf(GLOBAL_CONTEXT.route));
  if (
    !account ||
    account.writeState !== 'active' ||
    account.movedTo !== null ||
    !global ||
    global.writeState !== 'active' ||
    global.movedTo !== null ||
    account.node !== global.node
  )
    throw new ProblemError('dependency_unavailable');
}

export function composeGeoSubscriptions(deps: GeoSubscriptionDependencies) {
  const { pool, clock } = deps;
  const admit = (actor: Actor, clientAction: string, deadline: number) =>
    admitGroup({ pool, clock, access: deps.access, group: READ_GATE, actor, clientAction, deadline });

  async function readLocations(ids: readonly string[], actor: Actor | null, deadline: number, type?: string) {
    const requested = [...new Set(ids)];
    if (requested.length === 0) return [];
    const locations = await deps.readLocations(requested, deadline);
    const viewers = actor?.kind === 'account' ? [publicViewer, actor] : [publicViewer];
    let current = locations.filter((location) => requested.includes(location.subjectId));
    for (const viewer of viewers) {
      const subjectIds = current.map(({ subjectId }) => subjectId);
      if (subjectIds.length === 0) break;
      const summaries = await readCurrentSubjectSummaries(
        { pool, access: deps.access(), routeKey: deps.routeKey, actor: viewer, deadline },
        subjectIds,
      );
      const readable = current.filter(({ subjectId }) => {
        const summary = summaries.summaries.get(subjectId);
        return summary?.id === subjectId && (type === undefined || summary.type === type);
      });
      if (readable.length === 0) return [];
      const selection = await deps.readSelection(viewer, readable, deadline);
      current = readable.filter(({ subjectId }) => selection.has(subjectId));
      await summaries.verify();
    }
    return current;
  }

  const data = createGeoSubscriptionSources({
    readPlaceVersion: deps.readPlaceVersion,
    containingAreas: deps.containingAreas,
    matches: deps.matches,
    readActivityPlaces: deps.readActivityPlaces,
    readLocations,
    async readArea(id, viewer, deadline) {
      return (await readLocations([id], viewer, deadline, 'schema:AdministrativeArea'))[0] ?? null;
    },
    async requireCurrentPlace(location, deadline) {
      // Keep an asynchronously projected but still current adoption retryable.
      const { subjectId, versionId } = location;
      if (!(await deps.readSelection(publicViewer, [location], deadline)).has(subjectId)) return false;
      const projected = await deps.readLocations([subjectId], deadline);
      if (!projected.some((entry) => entry.subjectId === subjectId && entry.versionId === versionId))
        throw new ProblemError('dependency_unavailable');
      return true;
    },
  });

  const delivery = createGeoSubscriptionDelivery({
    pool,
    clock,
    ports: {
      checkGrant: (accountId, deadline) =>
        withBoundedReadConnection(pool, deadline, async (client) => {
          await requireGrantHomes(client, accountId);
          const [account] = await readNativeAccountStates(client, [accountId]);
          return (
            account?.kind === 'actor' &&
            account.state === 'active' &&
            !account.fenced &&
            (await readExplicitExposureGrant(client, READ_GATE, accountId))
          );
        }),
      async checkViewer(actor, deadline) {
        try {
          await admit(actor, READ_ACTION, deadline);
          return true;
        } catch (error) {
          if (error instanceof PlatformClosedError) return false;
          throw error;
        }
      },
      async lockGrant(client, accountId, occurredAt) {
        await requireGrantHomes(client, accountId);
        return lockGeoGrant(client, accountId, occurredAt);
      },
      discloseTarget: data.discloseTarget,
    },
  });

  return {
    commands: () =>
      createGeoSubscriptionCommands({
        pool,
        access: deps.access(),
        clock,
        grant: {
          action: CHANGE_ACTION,
          read: (actor, deadline) => admit(actor, READ_ACTION, deadline),
          prepare: (actor, _attempt, deadline) => admit(actor, CHANGE_ACTION, deadline),
          async authorize(client, actor) {
            await requireGrantHomes(client, actor.accountId);
            if (!(await lockGeoGrant(client, actor.accountId))) throw new PlatformClosedError();
            if (actor.requestedBy) {
              const principal = parseDelegationReference(actor.requestedBy)?.principalId;
              if (!principal || !(await lockGeoGrant(client, principal))) throw new PlatformClosedError();
            }
          },
        },
        normalizeCondition: normalizeGeoSubscriptionCondition,
        async prepareCondition(actor, condition, deadline) {
          if (condition.kind === 'area' && !(await data.resolveWindow(condition, actor, deadline)))
            throw new ProblemError('not_found', {
              errors: [{ pointer: '/condition/areaSubjectId', code: 'unsupported' }],
            });
        },
      }),
    disclose: delivery.disclose,
    sourcePage: createGeoSubscriptionSourcePage({ pool, delivery, sources: data.sources }),
  };
}
