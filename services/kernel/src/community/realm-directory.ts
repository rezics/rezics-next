import { ProblemError } from '../http/problem-error.ts';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import {
  DISCOVERY_CURSOR_LIFETIME,
  discoveryLimit,
  type DiscoveryDependencies,
  type DiscoveryPage,
} from './discovery.ts';
import { prepareDiscoveryAccess, readDiscoveryAvatars, readPublicRealmCards } from './discovery-projection-read.ts';
import { discoverySnapshot, discoverySnapshots } from './discovery-projection-store.ts';
import seekRealmIdentities from './sitemap-realms-page.sql';

const ZERO_ID = '00000000-0000-0000-0000-000000000000';

/** One native primary-key range and two current authorization passes on at most twenty source identities. */
export async function listRealmDirectory(
  deps: DiscoveryDependencies,
  deadline: number,
  input: { limit?: number; cursor?: string },
): Promise<DiscoveryPage> {
  const at = deps.clock();
  const budget = { deadline, now: deps.deadlineNow };
  const { limit, candidates } = discoveryLimit(input.limit);
  const binding: ListCursorBinding = {
    route: 'GET /v1/realms/discovery',
    viewer: null,
    query: { sort: 'all', limit },
  };
  let after: { route: number; id: string; epoch: number } | undefined;
  if (input.cursor !== undefined) {
    const decoded = await decodeListCursor(deps.tokens, binding, input.cursor, at);
    if (!decoded.ok || decoded.after.length !== 3) throw new ProblemError('invalid_cursor');
    const [route, id, expiresAt] = decoded.after;
    if (typeof route !== 'number' || typeof id !== 'string' || routeOf(id) !== route || typeof expiresAt !== 'number')
      throw new ProblemError('invalid_cursor');
    if (at.getTime() > expiresAt) throw new ProblemError('stale_cursor');
    after = { route, id, epoch: decoded.epoch };
  }
  const previousPartition = after ? partitionOf(after.route) : undefined;
  const { rows, end } = await discoverySnapshots(
    deps.pool,
    previousPartition === undefined ? [] : [previousPartition],
    budget,
    async (client, anchors) => {
      if (previousPartition !== undefined && anchors.get(previousPartition)?.epoch !== after?.epoch)
        throw new ProblemError('stale_cursor');
      const rows = await seekRealmIdentities.run(client, {
        route: after?.route ?? -1,
        id: after?.id ?? ZERO_ID,
        limit: candidates,
      });
      if (rows.length < candidates) return { rows, end: null };
      const last = rows.at(-1)!;
      const partition = partitionOf(last.route);
      const anchor = anchors.get(partition) ?? (await readPartition(client, partition));
      if (!anchor) throw new CommandUnavailableError('moved', partition);
      if (anchor.writeState !== 'active')
        throw new CommandUnavailableError(anchor.writeState, partition, anchor.movedTo);
      return { rows, end: { last, partition, epoch: anchor.epoch } };
    },
  );
  if (!rows.length) return { realms: [], next: null };

  const decisions = await prepareDiscoveryAccess(deps.pool, deps.access, deadline);
  const first = await readPublicRealmCards(
    deps.pool,
    decisions,
    rows.map(({ realm_id }) => realm_id),
    at.toISOString(),
    budget,
  );
  const avatars = await readDiscoveryAvatars(deps, deadline, first);
  const final = await readPublicRealmCards(deps.pool, decisions, [...first.keys()], deps.clock().toISOString(), budget);
  const realms = rows.flatMap(({ realm_id }) => {
    const card = final.get(realm_id);
    return card && first.get(realm_id)?.binding === card.binding
      ? [{ ...card.value, avatar: avatars.get(realm_id) ?? null }]
      : [];
  });
  if (!end) return { realms, next: null };
  await discoverySnapshot(deps.pool, end.partition, budget, async (_client, epoch) => {
    if (epoch !== end.epoch) throw new ProblemError('stale_cursor');
  });
  const next = await encodeListCursor(
    deps.tokens,
    binding,
    { epoch: end.epoch, after: [end.last.route, end.last.realm_id, at.getTime() + DISCOVERY_CURSOR_LIFETIME] },
    at,
  );
  return { realms, next };
}
