import type { Pool } from 'pg';
import { currentCommandWorkAssociation } from '../command/work-context.ts';
import type { Access, Actor } from '../request/access.ts';
import { deadlineClient, readViewerActions } from './domain-ports.ts';
import type { ViewerActionBindings, ViewerActionResource, ViewerActionResources } from '../access/viewer-actions.ts';
import { withConnection } from '../database/pool.ts';
import type { FollowingRealmProjection } from '../library/following-realm-contract.ts';
import { routeOf } from '../route/route.ts';
import { realmReadBanAccounts } from './eligibility-access-work.ts';
import { readRealm, realmViewerActionResource } from './realm-read.ts';
import { readRealmCategoryById } from './realm-category-identity.ts';
import { readActiveRealmAddressClaims } from './realm-address.ts';
import followingTargets from './following-realm-targets-page.sql';

const resourceType = 'community.realm';

export type FollowingRealmTargetDependencies = Readonly<{
  pool: Pool;
  access: Access;
  resources: ViewerActionResources;
  bindings: ViewerActionBindings;
  clock: () => Date;
}>;

// Resolve Access only after finding the category and keep both reads on the caller's deadline.
export async function readFollowableRealmCategory(
  pool: Pool,
  access: () => Access,
  actor: Actor,
  id: string,
  deadline: number,
) {
  const category = await readRealmCategoryById(pool, id, deadline);
  if (!category) return null;
  const realm = await readRealm({ pool, access: access() }, actor, category.realmId, { deadline });
  return realm && realm.contextId !== null
    ? {
        id: category.id,
        realmId: realm.realmId,
        category: category.key,
        revision: realm.headRevisionId,
        label: realm.title,
      }
    : null;
}

type Snapshot = Readonly<{
  realm_id: string;
  head_revision_id: string;
  lifecycle_version: string;
  address: string | null;
  title: string;
}>;

async function pageSnapshot(
  client: Parameters<ViewerActionResource['read']>[0],
  ids: readonly string[],
  at: string,
  actor: Actor,
) {
  const selected = ids.flatMap((id) => {
    const route = routeOf(id);
    return route === null ? [] : [{ id, route }];
  });
  if (!selected.length) return new Map<string, Snapshot>();
  const rows: readonly Snapshot[] = await followingTargets.run(client, {
    routes: selected.map(({ route }) => route),
    ids: selected.map(({ id }) => id),
    at,
    accounts: realmReadBanAccounts(actor),
  });
  return new Map(rows.map((row) => [row.realm_id, row] as const));
}

function sameRealm(current: Snapshot | undefined, expected: Snapshot | undefined): boolean {
  return (
    current !== undefined &&
    expected !== undefined &&
    current.head_revision_id === expected.head_revision_id &&
    current.lifecycle_version === expected.lifecycle_version &&
    current.address === expected.address
  );
}

function currentRealmResource(
  base: ViewerActionResource,
  expected: ReadonlyMap<string, Snapshot>,
): ViewerActionResource {
  return {
    ...base,
    async prepare(input) {
      const prepared = base.prepare ? await base.prepare(input) : base;
      return {
        ...prepared,
        async read(client, ids, at, time, work) {
          const native = await prepared.read(client, ids, at, time, work);
          const current = await pageSnapshot(client, ids, at, input.actor);
          return Object.fromEntries(
            ids.flatMap((id) => {
              const visibility = native[id];
              return visibility !== undefined && sameRealm(current.get(id), expected.get(id)) ? [[id, visibility]] : [];
            }),
          );
        },
      };
    },
  };
}

/** Resolve a fixed Following page in native Realm batches. */
export async function readFollowingRealmTargets(
  dependencies: FollowingRealmTargetDependencies,
  actor: Actor,
  ids: readonly string[],
  deadline: number,
): Promise<ReadonlyMap<string, FollowingRealmProjection>> {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return new Map();
  const observations = await withConnection(dependencies.pool, (connection) =>
    pageSnapshot(deadlineClient(connection, deadline), uniqueIds, dependencies.clock().toISOString(), actor),
  );
  const targets = [...observations.values()].flatMap(({ realm_id: realmId, address }) =>
    address === null ? [] : [{ realmId, address }],
  );
  const claims = targets.length
    ? await withConnection(dependencies.pool, (connection) =>
        readActiveRealmAddressClaims(deadlineClient(connection, deadline), targets),
      )
    : new Set<string>();
  const resources = new Map(dependencies.resources);
  resources.set(
    resourceType,
    currentRealmResource(resources.get(resourceType) ?? realmViewerActionResource, observations),
  );

  const projections = new Map<string, FollowingRealmProjection>(
    uniqueIds.map((id) => [
      id,
      { target: null, destination: { kind: 'unavailable' }, actions: { status: 'unavailable' } },
    ]),
  );
  const refs = [...observations.keys()].map((id) => ({ type: resourceType, id }));
  const work = currentCommandWorkAssociation()?.access;
  for (let offset = 0; offset < refs.length; offset += 100) {
    const result = await readViewerActions(
      {
        pool: dependencies.pool,
        access: dependencies.access,
        resources,
        bindings: dependencies.bindings,
        clock: dependencies.clock,
        ...(work ? { work } : {}),
      },
      actor,
      refs.slice(offset, offset + 100),
      deadline,
    );
    for (const resource of result.resources) {
      if (!('viewerActions' in resource)) continue;
      const snapshot = observations.get(resource.id);
      if (!snapshot) continue;
      const address =
        snapshot.address !== null && claims.has(JSON.stringify([resource.id, snapshot.address]))
          ? snapshot.address
          : null;
      projections.set(resource.id, {
        target: { id: resource.id, type: 'realm', label: snapshot.title },
        destination: { kind: 'realm', realmId: resource.id, address },
        actions: { status: 'available', resourceType, resourceId: resource.id, viewerActions: resource.viewerActions },
      });
    }
  }
  return projections;
}
