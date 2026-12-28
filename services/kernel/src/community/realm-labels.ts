import type { Pool } from 'pg';
import { readSnapshotPartitions } from '../database/read-snapshot.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import heads from '../content/community-presentation-realms.sql';
import { discoveryDescription } from './contract/index.ts';
import { prepareReadDecisions } from './domain-ports.ts';
import { readActiveRealmAddressClaims, realmAddressPartition } from './realm-address.ts';
import { realmViewerEligibility } from './realm-read.ts';

type Dependencies = { pool: Pool; access: Access };
type RealmLabel = { id: string; title: string; address: string | null; summary: string };

/** Prepare the reader before checkout. A composing directory can then use the same
 * repeatable-read snapshot for its keys, current Realm policy, claims and captions. */
export async function prepareRealmLabels(deps: Dependencies, actor: Actor, deadline: number) {
  const decisions = await prepareReadDecisions(deps.access, {
    actor,
    actions: new Set(['realm:read']),
    context: { pool: deps.pool, deadline },
  });
  const readEligibility = realmViewerEligibility(actor);
  return async (client: AccessClient, ids: readonly string[]): Promise<Map<string, RealmLabel>> => {
    if (!ids.length) return new Map();
    if (ids.length > 20 || new Set(ids).size !== ids.length) throw new ProblemError('invalid_request');
    const keys = ids.map((id) => {
      const route = routeOf(id);
      if (route === null) throw new ProblemError('invalid_request');
      return { route, id };
    });
    await readSnapshotPartitions(
      client,
      keys.map(({ route }) => partitionOf(route)),
    );
    const present = new Set<string>();
    const decisionsById = await decisions.decide(client, {
      action: 'realm:read',
      resourceType: 'community.realm',
      ids,
      async eligibility(connection, requested, at) {
        const floor = await readEligibility(connection, requested, at);
        // A protected Realm supplies false and can have a grant. A banned,
        // inactive or missing Realm supplies no key and must never be released.
        for (const id of Object.keys(floor)) present.add(id);
        return Object.fromEntries(requested.map((id) => [id, floor[id] === true]));
      },
    });
    const admitted = keys.filter(({ id }) => present.has(id) && decisionsById[id]?.allowed);
    if (!admitted.length) return new Map();
    const rows = await heads.run(client, { keys: JSON.stringify(admitted) });
    const byId = new Map(rows.map((row) => [row.realm_id, row]));
    const addressed = rows.flatMap((row) => (row.address ? [{ realmId: row.realm_id, address: row.address }] : []));
    if (addressed.length)
      await readSnapshotPartitions(
        client,
        addressed.map(({ address }) => realmAddressPartition(address)),
      );
    const claims = await readActiveRealmAddressClaims(client, addressed);
    const labels = new Map<string, RealmLabel>();
    for (const { id } of admitted) {
      const row = byId.get(id);
      if (!row) throw new ProblemError('dependency_unavailable');
      const address = row.address && claims.has(JSON.stringify([id, row.address])) ? row.address : null;
      labels.set(id, { id, title: row.title, address, summary: discoveryDescription(row.summary) });
    }
    return labels;
  };
}

export async function readRealmLabels(deps: Dependencies, actor: Actor, ids: readonly string[], deadline: number) {
  if (!ids.length) return new Map<string, RealmLabel>();
  const read = await prepareRealmLabels(deps, actor, deadline);
  return withBoundedReadOnlyTransaction(deps.pool, deadline, (client) => read(client, ids));
}
