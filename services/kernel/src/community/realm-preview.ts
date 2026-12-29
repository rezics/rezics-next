import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { mintReadTime, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readSnapshotPartitions } from '../database/read-snapshot.ts';
import type { AccessClient, Actor, ReadDecisions } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readRealmPresentationHeads } from './active-realm-head.ts';
import { discoveryDescription } from './contract/index.ts';
import { normalizeHandle, prepareReadDecisions } from './domain-ports.ts';
import { realmPresentation } from './presentation.ts';
import { readActiveRealmAddressClaims, readRealmAddress, realmAddressPartition } from './realm-address.ts';
import {
  realmPolicy,
  RealmJoinPolicySchema,
  RealmPublicDescriptionSchema,
  RealmVisibilitySchema,
} from './realm-policy.ts';
import { realmViewerEligibility } from './realm-read.ts';
import type { RealmDependencies } from './realm.ts';

export function RealmPreviewSchema() {
  return memoizedValue(RealmPreviewSchema, () =>
    t.Object(
      {
        realmId: t.String({ format: 'uuid' }),
        address: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
        title: t.String({ minLength: 1, maxLength: 1024 }),
        publicDescription: RealmPublicDescriptionSchema,
        visibility: RealmVisibilitySchema,
        discoverability: t.Union([t.Literal('listed'), t.Literal('unlisted')]),
        joinPolicy: RealmJoinPolicySchema,
      },
      { additionalProperties: false },
    ),
  );
}

type RealmPreview = Static<ReturnType<typeof RealmPreviewSchema>>;
type Key = Readonly<{ route: number; id: string }>;
type Surface = 'directory' | 'rank' | { reader: Actor };
type PreviewSource = {
  preview: RealmPreview;
  description: string;
  avatarMediaId: string | null;
  revision: string;
  lifecycleVersion: string;
  contextId: string | null;
};
type Dependencies = Pick<RealmDependencies, 'pool' | 'access' | 'clock'>;
const anonymous = { kind: 'anonymous' } as const;

/** Public listing permission never borrows the caller's private grants. */
export function prepareRealmPreviews(deps: Pick<Dependencies, 'pool' | 'access'>, deadline: number) {
  return prepareReadDecisions(deps.access, {
    actor: anonymous,
    actions: new Set(['realm:read']),
    context: { pool: deps.pool, deadline },
  });
}

/** Only a card can leave this observation. A private Realm can disclose its
 * introduction without granting realm:read on the Realm, its labels or Home.
 * Callers own a repeatable snapshot with the exact Realm partition bound. */
export async function readRealmPreviews(
  client: AccessClient,
  decisions: ReadDecisions,
  keys: readonly Key[],
  time: AuthoritativeTime,
  surface: Surface,
) {
  if (keys.length > 100) throw new RangeError('Realm preview accepts at most 100 keys');
  const result = new Map<string, PreviewSource>();
  if (!keys.length) return result;
  const direct = typeof surface === 'object';
  const heads = await readRealmPresentationHeads(client, keys);
  const candidates = new Map(
    heads
      .filter(
        (head) =>
          (head.discoverability === 'listed' || (direct && head.discoverability === 'unlisted')) &&
          (head.visibility === 'public' || (surface !== 'rank' && head.visibility === 'protected')),
      )
      .map((head) => [head.realm_id, head]),
  );
  if (!candidates.size) return result;
  const eligible = realmViewerEligibility(direct ? surface.reader : anonymous);
  const present = new Set<string>();
  const allowed = await decisions.decide(
    client,
    {
      action: 'realm:read',
      resourceType: 'community.realm',
      ids: [...candidates.keys()],
      async eligibility(connection, ids, at) {
        const readers = await eligible(connection, ids, at);
        // A blocked, removed or not-yet-active head has no key. A protected
        // head has a false content floor and may publish just its introduction.
        return Object.fromEntries(
          ids.map((id) => {
            const head = candidates.get(id);
            const visible = !!head && readers[id] === (head.visibility === 'public');
            if (visible) present.add(id);
            return [id, visible];
          }),
        );
      },
    },
    time,
  );
  const admitted = [...candidates.values()].filter(
    (head) => present.has(head.realm_id) && allowed[head.realm_id]?.allowed,
  );
  const addressed = admitted.flatMap((head) =>
    head.address ? [{ realmId: head.realm_id, address: head.address }] : [],
  );
  if (addressed.length)
    await readSnapshotPartitions(
      client,
      addressed.map(({ address }) => realmAddressPartition(address)),
    );
  const claims = await readActiveRealmAddressClaims(client, addressed);
  for (const head of admitted) {
    const { visibility, discoverability, joinPolicy, publicDescription } = realmPolicy(
      {
        visibility: head.visibility,
        discoverability: head.discoverability,
        joinPolicy: head.join_policy,
        publicDescription: head.public_description,
      },
      TypeError,
    );
    if (discoverability === 'hidden') continue;
    const address = head.address && claims.has(JSON.stringify([head.realm_id, head.address])) ? head.address : null;
    result.set(head.realm_id, {
      preview: {
        realmId: head.realm_id,
        title: head.title,
        address,
        publicDescription,
        visibility,
        discoverability,
        joinPolicy,
      },
      description: discoveryDescription(visibility === 'public' ? head.summary : head.public_description),
      avatarMediaId: visibility === 'public' ? realmPresentation(head.presentation).avatarMediaId : null,
      revision: head.head_revision_id,
      lifecycleVersion: head.lifecycle_version,
      contextId: head.context_id,
    });
  }
  return result;
}

export async function readRealmPreview(
  deps: Dependencies,
  actor: Actor,
  target: { realmId: string } | { address: string },
  deadline: number,
): Promise<RealmPreview | null> {
  let address: string | null = null;
  if ('address' in target) {
    try {
      address = normalizeHandle(target.address);
    } catch {
      return null;
    }
  }
  const decisions = await prepareRealmPreviews(deps, deadline);
  return withBoundedReadOnlyTransaction(deps.pool, deadline, async (client) => {
    let id: string;
    if (address !== null) {
      await readSnapshotPartitions(client, [realmAddressPartition(address)]);
      const claim = await readRealmAddress(client, address);
      if (!claim) return null;
      id = claim.realmId;
    } else if ('realmId' in target) id = target.realmId;
    else return null;
    const route = routeOf(id);
    if (route === null) return null;
    await readSnapshotPartitions(client, [partitionOf(route)]);
    const time = await mintReadTime(client, deps.clock);
    const cards = await readRealmPreviews(client, decisions, [{ id, route }], time, { reader: actor });
    const preview = cards.get(id)?.preview;
    if (!preview || (address !== null && preview.address !== address)) return null;
    return preview;
  });
}
