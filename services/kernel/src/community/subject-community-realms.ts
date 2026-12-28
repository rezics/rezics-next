import { createHash } from 'node:crypto';
import { requireAccessDeadline } from '../access/unavailable.ts';
import {
  noEffect,
  principalCommandIdentity,
  runCommand,
  mintReadTime,
  type CommandAttempt,
} from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readRealmPresentationHeads } from '../content/realm-presentation-heads.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessCheck, AccessClient, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { systemCommunityAmbient, type CommunityAmbient } from './ambient.ts';
import {
  accessCheck,
  deadlineClient,
  globalContextAnchor,
  resourceAuthorization,
  subjectReadEligibility,
} from './domain-ports.ts';
import { readAdoptedRealm } from './publication.ts';
import { readActiveRealmAddressClaims } from './realm-address.ts';
import { allowRealmRead } from './realm-read.ts';
import type { RealmDependencies } from './realm.ts';

type Dependencies = RealmDependencies & Partial<CommunityAmbient>;
type Context = Readonly<{ actor: Actor; deadline: number }>;
type SubjectKey = Readonly<{ route: number; id: string }>;

export const SUBJECT_COMMUNITY_MAX_SOURCES = 4;
export const SUBJECT_COMMUNITY_MAX_REALMS = 10;
const admissionsInFlight = 4;
const notFound = () => new ProblemError('not_found');

type Configuration = Readonly<{
  revision: string | null;
  sourceRealmIds: readonly string[];
  officialRealmId: string | null;
}>;
type VisibleConfiguration = Readonly<{
  revision: string | null;
  sourceRealmIds: string[];
  officialRealmId: string | null;
  withheld: boolean;
}>;

type RealmEntry = Readonly<{
  id: string;
  title: string;
  address?: string;
  visibility: 'public' | 'protected';
  official: boolean;
  includeInFeed: boolean;
}>;

const emptyConfiguration: Configuration = { revision: null, sourceRealmIds: [], officialRealmId: null };

function subjectKey(id: string): SubjectKey {
  const route = routeOf(id);
  if (route === null) throw notFound();
  return { route, id };
}

function boundedSnapshot<T>(
  deps: Pick<Dependencies, 'pool'>,
  deadline: number,
  work: (client: AccessClient) => Promise<T>,
): Promise<T> {
  return withBoundedReadOnlyTransaction(
    deps.pool,
    deadline,
    (connection) => work(deadlineClient(connection, deadline)),
    { isUncertainSettledQueryError: () => true },
  );
}

async function selectedRealms<T, U>(rows: readonly T[], selection: (row: T) => Promise<U>): Promise<U[]> {
  const observed: U[] = [];
  for (let offset = 0; offset < rows.length; offset += admissionsInFlight) {
    observed.push(...(await Promise.all(rows.slice(offset, offset + admissionsInFlight).map(selection))));
  }
  return observed;
}

async function subjectCheck(deps: Dependencies, key: SubjectKey, context: Context) {
  return accessCheck(
    deps.access,
    context.actor,
    'subject:read',
    { ...key, eligibility: subjectReadEligibility(key) },
    { pool: deps.pool, deadline: context.deadline },
  );
}

async function requireSubject(deps: Dependencies, key: SubjectKey, context: Context) {
  const check = await subjectCheck(deps, key, context);
  if (!(await boundedSnapshot(deps, context.deadline, (client) => allowRealmRead(check, client)))) throw notFound();
}

async function requireEditor(deps: Dependencies, context: Context) {
  if (context.actor.kind !== 'account') throw new ProblemError('forbidden');
  const check = await accessCheck(deps.access, context.actor, 'context:adopt', globalContextAnchor.resource, {
    pool: deps.pool,
    deadline: context.deadline,
  });
  const allowed = await boundedSnapshot(deps, context.deadline, async (client) => {
    const time = await mintReadTime(client, deps.clock);
    return (await globalContextAnchor.validate(client, time)) && (await allowRealmRead(check, client, time));
  });
  if (!allowed) throw new ProblemError('forbidden');
}

async function readConfiguration(client: AccessClient, key: SubjectKey): Promise<Configuration> {
  const result = await client.query<Configuration>(
    `SELECT revision_id AS revision, source_realm_ids AS "sourceRealmIds", official_realm_id AS "officialRealmId"
     FROM community.subject_community_realms WHERE route=$1 AND subject_id=$2`,
    [key.route, key.id],
  );
  return result.rows[0] ?? emptyConfiguration;
}

/** Realm publication is current regardless of relationship projection or settings revision. */
async function adopted(deps: Dependencies, subject: SubjectKey, context: Context, realmId: string) {
  requireAccessDeadline(context.deadline);
  return readAdoptedRealm({ ...systemCommunityAmbient, ...deps }, realmId, subject.id, context);
}

async function confirmConfiguration(
  deps: Dependencies,
  key: SubjectKey,
  context: Context,
  config: Configuration,
  epoch?: number,
): Promise<void> {
  const check = await subjectCheck(deps, key, context);
  await boundedSnapshot(deps, context.deadline, async (client) => {
    if (!(await allowRealmRead(check, client))) throw notFound();
    const home = await readPartition(client, partitionOf(key.route));
    if (!home || home.writeState === 'moved' || (epoch !== undefined && home.epoch !== epoch)) {
      throw new ProblemError('partition_unavailable');
    }
    if ((await readConfiguration(client, key)).revision !== config.revision) {
      throw new ProblemError('dependency_unavailable');
    }
  });
}

/** Content reads at most four opted-in realms here. The returned ids disclose
 * only each independently admitted, currently adopted Realm/Subject relationship.
 */
export async function readSubjectCommunityRealmSources(deps: Dependencies, subjectId: string, context: Context) {
  const key = subjectKey(subjectId);
  const check = await subjectCheck(deps, key, context);
  const config = await boundedSnapshot(deps, context.deadline, async (client) => {
    if (!(await allowRealmRead(check, client))) throw notFound();
    return readConfiguration(client, key);
  });
  const sources = await selectedRealms(config.sourceRealmIds, async (realmId) =>
    (await adopted(deps, key, context, realmId)) ? realmId : null,
  );
  await confirmConfiguration(deps, key, context, config);
  return sources.filter((id): id is string => id !== null).sort();
}

export async function listSubjectCommunityRealms(
  deps: Dependencies & { tokens: KeyRing },
  subjectId: string,
  context: Context,
  input: { realmId?: string; cursor?: string; limit?: number },
): Promise<{ realms: RealmEntry[]; next: string | null }> {
  const key = subjectKey(subjectId);
  const limit = input.limit ?? 6;
  if (input.realmId !== undefined && (routeOf(input.realmId) === null || input.cursor !== undefined))
    throw new ProblemError('invalid_request');
  if (!Number.isInteger(limit) || limit < 1 || limit > SUBJECT_COMMUNITY_MAX_REALMS) {
    throw new ProblemError('invalid_request');
  }
  const binding: ListCursorBinding = {
    route: 'subject.community-realms',
    viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
    query: { subjectId, limit },
  };
  const cursor =
    input.cursor === undefined ? null : await decodeListCursor(deps.tokens, binding, input.cursor, deps.clock());
  if (
    cursor &&
    (!cursor.ok ||
      cursor.after.length !== 1 ||
      typeof cursor.after[0] !== 'string' ||
      routeOf(cursor.after[0]) === null)
  ) {
    throw new ProblemError('invalid_cursor');
  }
  const after = cursor?.ok ? String(cursor.after[0]) : '00000000-0000-0000-0000-000000000000';
  const check = await subjectCheck(deps, key, context);
  const scan = limit * 2;
  const selection = await boundedSnapshot(deps, context.deadline, async (client) => {
    if (!(await allowRealmRead(check, client))) throw notFound();
    const home = await readPartition(client, partitionOf(key.route));
    if (!home || home.writeState === 'moved') throw new ProblemError('partition_unavailable');
    if (cursor?.ok && cursor.epoch !== home.epoch) throw new ProblemError('invalid_cursor');
    const config = await readConfiguration(client, key);
    // A Thread return knows its place. Check that adoption directly, even beyond the directory window.
    let keys: string[];
    if (input.realmId !== undefined) keys = [input.realmId];
    else {
      const { rows } = await client.query<{ realmId: string }>(
        `SELECT realm_id AS "realmId" FROM community.publication_subject_candidate
         WHERE route=$1 AND subject_id=$2 AND realm_id>$3 ORDER BY realm_id LIMIT $4`,
        [key.route, key.id, after, scan + 1],
      );
      const configured = configuredIds(config).filter((id) => id > after);
      keys = [...new Set([...rows.map(({ realmId }) => realmId), ...configured])].sort().slice(0, scan + 1);
    }
    // Batch the same bounded candidate window. Only a matching, subsequently admitted
    // Realm head can disclose one of these addresses. The spare cursor key is never hydrated.
    const candidates = keys.slice(0, scan).map((id) => ({ id, route: routeOf(id) }));
    const heads = candidates.length
      ? await readRealmPresentationHeads(client, { keys: JSON.stringify(candidates) })
      : [];
    const targets = heads.flatMap((row) => (row.address ? [{ realmId: row.realm_id, address: row.address }] : []));
    const active = await readActiveRealmAddressClaims(client, targets);
    const addresses = new Map(
      heads.flatMap((row) =>
        row.address && active.has(JSON.stringify([row.realm_id, row.address]))
          ? [[row.realm_id, { address: row.address, head: row.head_revision_id }] as const]
          : [],
      ),
    );
    return { keys, config, epoch: home.epoch, addresses };
  });
  const realms: RealmEntry[] = [];
  let last = 0;
  const window = selection.keys.slice(0, scan);
  while (last < window.length && realms.length < limit) {
    const entries = await selectedRealms(
      window.slice(last, last + Math.min(admissionsInFlight, limit - realms.length)),
      async (realmId) => {
        const realm = await adopted(deps, key, context, realmId);
        if (!realm) return null;
        const claim = selection.addresses.get(realmId);
        return {
          id: realmId,
          title: realm.title,
          visibility: realm.visibility,
          ...(claim?.head === realm.realmHead ? { address: claim.address } : {}),
          official: selection.config.officialRealmId === realmId,
          includeInFeed: selection.config.sourceRealmIds.includes(realmId),
        };
      },
    );
    last += entries.length;
    for (const entry of entries) if (entry) realms.push(entry);
  }
  await confirmConfiguration(deps, key, context, selection.config, selection.epoch);
  const frontier = last < selection.keys.length ? selection.keys[last - 1] : undefined;
  return {
    realms,
    next: frontier
      ? await encodeListCursor(deps.tokens, binding, { epoch: selection.epoch, after: [frontier] }, deps.clock())
      : null,
  };
}

function configuredIds(config: Configuration) {
  return [...new Set([...config.sourceRealmIds, ...(config.officialRealmId ? [config.officialRealmId] : [])])];
}

async function discloseConfiguration(
  deps: Dependencies,
  key: SubjectKey,
  context: Context,
  config: Configuration,
): Promise<VisibleConfiguration> {
  const candidateIds = configuredIds(config);
  const admitted = new Set(
    await selectedRealms(candidateIds, async (id) => ((await adopted(deps, key, context, id)) ? id : null)),
  );
  return {
    revision: config.revision,
    sourceRealmIds: config.sourceRealmIds.filter((id) => admitted.has(id)),
    officialRealmId: admitted.has(config.officialRealmId) ? config.officialRealmId : null,
    withheld: candidateIds.some((id) => !admitted.has(id)),
  };
}

export async function readSubjectCommunityRealmConfiguration(deps: Dependencies, subjectId: string, context: Context) {
  const key = subjectKey(subjectId);
  await requireEditor(deps, context);
  await requireSubject(deps, key, context);
  const config = await boundedSnapshot(deps, context.deadline, (client) => readConfiguration(client, key));
  const result = await discloseConfiguration(deps, key, context, config);
  await requireEditor(deps, context);
  await confirmConfiguration(deps, key, context, config);
  return result;
}

export async function configureSubjectCommunityRealms(
  deps: Dependencies,
  subjectId: string,
  context: Context & { idempotencyKey: string },
  input: Configuration,
) {
  const key = subjectKey(subjectId);
  if (context.actor.kind !== 'account') throw new ProblemError('forbidden');
  const sources = [...new Set(input.sourceRealmIds)].sort();
  if (
    sources.length !== input.sourceRealmIds.length ||
    sources.length > SUBJECT_COMMUNITY_MAX_SOURCES ||
    (input.revision !== null && routeOf(input.revision) !== key.route) ||
    configuredIds(input).some((id) => routeOf(id) === null || id === globalContextAnchor.resource.id)
  ) {
    throw new ProblemError('invalid_request');
  }
  const partition = partitionOf(key.route);
  const revision = newId(key.route);
  const identity = principalCommandIdentity(context.actor);
  const desired = { revision, sourceRealmIds: sources, officialRealmId: input.officialRealmId };
  const checks = new WeakMap<CommandAttempt, AccessCheck>();
  const authority = resourceAuthorization({
    access: deps.access,
    actor: context.actor,
    action: 'context:adopt',
    anchor: globalContextAnchor,
    context: { pool: deps.pool, deadline: context.deadline, partition },
  });
  return runCommand(
    deps.pool,
    {
      ...identity,
      partition,
      clock: deps.clock,
      deadline: context.deadline,
      receipt: {
        kind: 'community.subject-realms.configure',
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(JSON.stringify([key.id, input.revision, sources, input.officialRealmId]))
          .digest(),
      },
      authorization: {
        ...authority,
        async prepare(attempt) {
          const evidence = await authority.prepare?.(attempt);
          const check = await subjectCheck(deps, key, context);
          const publications = await selectedRealms(configuredIds(input), (id) => adopted(deps, key, context, id));
          if (publications.some((publication) => !publication)) throw notFound();
          checks.set(attempt, check);
          return evidence;
        },
        async authorize(tx, attempt, evidence) {
          const mode = await authority.authorize(tx, attempt, evidence);
          const check = checks.get(attempt);
          if (!check || !(await allowRealmRead(check, tx, attempt.time))) throw notFound();
          return mode;
        },
      },
    },
    async (tx) => {
      const prior = await readConfiguration(tx, key);
      if (prior.revision !== input.revision) throw new ProblemError('precondition_failed');
      if (
        JSON.stringify(prior.sourceRealmIds) === JSON.stringify(sources) &&
        prior.officialRealmId === input.officialRealmId
      ) {
        return noEffect(prior);
      }
      const changed = await tx.query(
        `INSERT INTO community.subject_community_realms (route,subject_id,revision_id,source_realm_ids,official_realm_id)
         VALUES ($1,$2,$3,$4::uuid[],$5)
         ON CONFLICT (route,subject_id) DO UPDATE SET revision_id=EXCLUDED.revision_id,
           source_realm_ids=EXCLUDED.source_realm_ids, official_realm_id=EXCLUDED.official_realm_id
         WHERE community.subject_community_realms.revision_id=$6`,
        [key.route, key.id, revision, sources, input.officialRealmId, input.revision],
      );
      if (changed.rowCount !== 1) throw new ProblemError('precondition_failed');
      return {
        value: desired,
        events: [
          { type: 'com.rezics.community.subject-realms.configured.v1', subject: key.id, data: { subjectId: key.id } },
        ],
      };
    },
  );
}
