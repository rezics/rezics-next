import { COLLECTION_TYPE } from '@rezics/definitions/contract';
import { collectionCapabilities } from './collection-capabilities.ts';
/** Native public Collection card hydration. Search candidates and index hints carry no authority here. */
import { createHash } from 'node:crypto';
import {
  prepareCollectionDiscoveryContext,
  prepareDiscoveryCurators,
  readDiscoveryMemberKeys,
  readDiscoverySubjectMembership,
  type CollectionDiscoveryContext,
  type CollectionCurator,
  type DiscoveryMemberKey,
} from './collection-discovery-context.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { AccessUnavailableError, CommandUnavailableError } from '../access/contract/errors.ts';
import { mintReadTime, releaseOperationalTime, type AuthoritativeTime } from '../command/command.ts';
import { withCollectionDiscoveryReadSnapshot } from './collection-discovery-read-connection.ts';
import { readNativePartitionCoverage, readPartitions, type Partition } from '../partition/partition.ts';
import {
  readFollowCountHealthObservation,
  type FollowCountHealthObservation,
} from './adapters/follow-count-observation.ts';
import { readCollectionDiscoveryFollowCounts } from './adapters/follow-count-discovery.ts';
import { FollowCountUnavailableError } from './contract/index.ts';
import { prepareReadDecisions } from '../request/access-check.ts';
import { snapshotReadActor, type Actor } from '../request/access.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import {
  collectionPresentation,
  readablePresentationCover,
  type CollectionPresentation,
  type PresentationDependencies,
} from './collection-presentation.ts';
import { readDiscoveryOutputs } from './collection-discovery-summaries-output.ts';
import rowsQuery from './collection-discovery-summaries-rows.sql';
import type { CollectionOutputPublication } from './collection-source-output.ts';
import type { PublicCollectionDiscoverySummary } from './contract/index.ts';
import type {
  CollectionDiscoveryQuery,
  CollectionDiscoveryRecency,
  CollectionPresentationKind,
} from './collection-discovery-source.ts';

export const MAX_COLLECTION_DISCOVERY_SUMMARIES = 100;
export type PublicCollectionDiscoveryContext = Readonly<{
  actor: Actor;
  /** The single native owner partition, not an index partition or an inferred actor home. */
  partition: number;
  deadline: number;
  /** Borrowed native read time. Hydration never releases a caller-owned capability. */
  time?: AuthoritativeTime;
  languages?: readonly string[];
}>;
export type PublicCollectionDiscoveryRequest = Readonly<{
  ids: readonly string[];
  context: PublicCollectionDiscoveryContext;
}>;
type Card = Omit<CollectionPresentation, 'coverMediaId'> &
  CollectionDiscoveryContext &
  Readonly<{
    kind: 'collection';
    id: string;
    destination: `/collections/${string}`;
    title: string;
    description: string | null;
    visibility: 'public';
    revision: number;
    sourceGeneration: string;
  }>;
export type PublicCollectionDiscoveryOperand = Readonly<{
  id: string;
  presentationKind: CollectionPresentationKind;
  curator: CollectionCurator;
  subjectMembership:
    | Readonly<{ state: 'available'; subjectId: string; matches: boolean }>
    | Readonly<{ state: 'withheld' }>
    | null;
  popularity: Readonly<{ followers: string }> | null;
  recency: CollectionDiscoveryRecency;
  eligible: Readonly<{
    presentationKind: boolean | null;
    curator: boolean | null;
    subject: boolean | null;
  }>;
}>;
export type PublicCollectionDiscoveryResult =
  | Readonly<{
      state: 'ready';
      summaries: readonly PublicCollectionDiscoverySummary[];
      operands: readonly PublicCollectionDiscoveryOperand[];
      queryObservation: string;
    }>
  | Readonly<{
      state: 'unavailable';
      reason: 'native_authority' | 'changed' | 'access' | 'partition' | 'deadline' | 'follow_count';
    }>;
export type PublicCollectionDiscoveryDependencies = PresentationDependencies & {
  readResources?: import('../resource/reader.ts').ResourceReader;
};

type Row = Awaited<ReturnType<typeof rowsQuery.run>>[number];
type Observed = {
  row: Row;
  output: CollectionOutputPublication | null;
  authority: boolean;
  signature: string;
  members: readonly DiscoveryMemberKey[];
  subjectMatches: boolean | null;
  followers: string | null;
};
type Round = {
  owners: ReadonlyMap<number, Partition>;
  topology: string | null;
  followCountHealth?: FollowCountHealthObservation;
  rows: ReadonlyMap<string, Observed>;
};

function presentationMatches(
  filter: CollectionPresentationKind | undefined,
  presentationKind: CollectionPresentationKind,
): boolean | null {
  if (!filter) return null;
  return filter.kind === 'mixed'
    ? presentationKind.kind === 'mixed'
    : presentationKind.kind === 'owner' && presentationKind.id === filter.id;
}

function recency(row: Row): CollectionDiscoveryRecency {
  return [row.membershipKind === 'curated' ? row.updatedAtEpochMicros : null, row.route, row.id];
}

function operand(
  observed: Observed,
  curator: CollectionCurator,
  query: CollectionDiscoveryQuery,
  queryCurator: CollectionCurator | null | undefined,
  querySubject: { id: string } | null | undefined,
): PublicCollectionDiscoveryOperand {
  const presentationKind: CollectionPresentationKind =
    observed.row.presentationKind === null ? { kind: 'mixed' } : { kind: 'owner', id: observed.row.presentationKind };
  const subjectMembership =
    query.subjectId === undefined
      ? null
      : querySubject
        ? { state: 'available' as const, subjectId: query.subjectId, matches: observed.subjectMatches ?? false }
        : { state: 'withheld' as const };
  return {
    id: observed.row.id,
    presentationKind,
    curator,
    subjectMembership,
    popularity: query.popularity ? (observed.followers === null ? null : { followers: observed.followers }) : null,
    recency: recency(observed.row),
    eligible: {
      presentationKind: presentationMatches(query.presentationKind, presentationKind),
      curator:
        query.curatorAccountId === undefined
          ? null
          : queryCurator?.state === 'available' && curator.state === 'available'
            ? queryCurator.id === curator.id
            : false,
      subject: query.subjectId === undefined ? null : querySubject ? (observed.subjectMatches ?? false) : null,
    },
  };
}

/** Copy and validate the complete request before Access preparation or any owner checkout. */
function request(ids: readonly string[], context: PublicCollectionDiscoveryContext) {
  if (
    !context ||
    !Number.isInteger(context.partition) ||
    context.partition < 0 ||
    context.partition >= PARTITIONS ||
    !Number.isFinite(context.deadline) ||
    !context.actor ||
    (context.actor.kind !== 'anonymous' && context.actor.kind !== 'account') ||
    !Array.isArray(ids) ||
    ids.length > MAX_COLLECTION_DISCOVERY_SUMMARIES
  )
    throw new RangeError('Invalid public Collection discovery request');
  for (const id of ids) {
    const route = routeOf(id);
    if (route === null || partitionOf(route) !== context.partition)
      throw new RangeError('Public Collection discovery requires full keys in one partition');
  }
  const actor = snapshotReadActor(context.actor);
  return { ids: [...new Set(ids)], context: { ...context, actor } };
}

function publicRow(row: Row): boolean {
  return row.state === 'active' && row.visibility === 'public';
}

/** A null curator is accepted only on the existing native retained curated header. Dynamic
 * retention cannot be inferred from de-identification, a cached head or a deleted account.
 */
function nativeAuthority(row: Row, output: CollectionOutputPublication | null): boolean {
  if (row.membershipKind === 'curated')
    return row.deidentified || (row.ownerState !== null && row.ownerState !== 'deleted');
  return (
    row.membershipKind === 'dynamic' &&
    !row.deidentified &&
    row.ownerState !== null &&
    row.ownerState !== 'deleted' &&
    output !== null
  );
}

function signature(row: Row, output: CollectionOutputPublication | null): string {
  // The internal observation is never spread into a DTO. It includes terminal owner evidence,
  // source incarnation and actual selected publication, including its independent member fence.
  return JSON.stringify([row, output]);
}

async function round(
  dependencies: PublicCollectionDiscoveryDependencies,
  ids: readonly string[],
  context: Omit<PublicCollectionDiscoveryContext, 'partition'>,
  partitions: readonly number[],
  coLocated: boolean,
  query: CollectionDiscoveryQuery = {},
): Promise<Round | undefined> {
  requireAccessDeadline(context.deadline);
  // Foreign authority is prepared while no Library connection is held. Repeat on final disclosure.
  const decisions = await prepareReadDecisions(dependencies.access, {
    actor: context.actor,
    actions: new Set(['collection:read']),
    ...(context.time ? { time: context.time } : {}),
    context: { pool: dependencies.pool, deadline: context.deadline, ...(context.time ? { time: context.time } : {}) },
  });
  return withCollectionDiscoveryReadSnapshot(dependencies.pool, context.deadline, async (client) => {
    let ownedTime: AuthoritativeTime | undefined;
    try {
      const time = context.time ?? (ownedTime = await mintReadTime(client, dependencies.clock));
      const topology = coLocated ? await readNativePartitionCoverage(client) : null;
      if (coLocated && !topology) return;
      const owners = new Map((await readPartitions(client, partitions)).map((owner) => [owner.partitionNo, owner]));
      for (const partition of partitions) {
        const owner = owners.get(partition);
        if (!owner || owner.writeState !== 'active' || owner.movedTo !== null)
          throw new CommandUnavailableError('fenced', partition);
      }
      const rows = await rowsQuery.run(client, { routes: ids.map((id) => routeOf(id)!), ids: [...ids] });
      const byId = new Map(rows.map((row) => [row.id, row]));
      if (rows.length > ids.length || byId.size !== rows.length || rows.some((row) => !ids.includes(row.id)))
        throw new Error('Native Collection discovery returned unexpected keys');
      const allowed = await decisions.decide(
        client,
        {
          action: 'collection:read',
          resourceType: 'library.collection',
          ids,
          // All facts are owner-read in this snapshot. No hints, caller flags or ordinary grant
          // can turn unlisted/private/inactive metadata into a public discovery contribution.
          eligibility: async () =>
            Object.fromEntries(ids.map((id) => [id, !!byId.get(id) && publicRow(byId.get(id)!)])),
        },
        time,
      );
      if (ids.some((id) => typeof allowed[id]?.allowed !== 'boolean')) throw new AccessUnavailableError('overloaded');
      const visible = rows.filter((row) => publicRow(row) && allowed[row.id]!.allowed);
      const outputs = await readDiscoveryOutputs(
        client,
        visible.filter((row) => row.membershipKind === 'dynamic'),
      );
      const memberKeys = await readDiscoveryMemberKeys(
        client,
        visible.map((row) => ({ ...row, outputGeneration: outputs.get(row.id)?.generation ?? null })),
      );
      const contextSources = visible.map((row) => ({
        ...row,
        outputGeneration: outputs.get(row.id)?.generation ?? null,
      }));
      const subjectMembership =
        query.subjectId === undefined
          ? new Map<string, boolean>()
          : await readDiscoverySubjectMembership(client, contextSources, query.subjectId);
      const followCountHealth = query.popularity ? await readFollowCountHealthObservation(client) : undefined;
      const followCounts = query.popularity
        ? await readCollectionDiscoveryFollowCounts(
            client,
            visible.map((row) => ({ route: row.route, id: row.id })),
          )
        : new Map<string, string | null>();
      if (
        query.popularity &&
        visible.some((row) => followCounts.get(row.id) === undefined || followCounts.get(row.id) === null)
      )
        throw new FollowCountUnavailableError('A public Collection follow total is unavailable');
      const observed = new Map<string, Observed>();
      for (const row of visible) {
        const output = outputs.get(row.id) ?? null;
        const subjectMatches = query.subjectId === undefined ? null : (subjectMembership.get(row.id) ?? false);
        const followers = query.popularity ? followCounts.get(row.id)! : null;
        observed.set(row.id, {
          row,
          output,
          authority: nativeAuthority(row, output),
          members: memberKeys.get(row.id) ?? [],
          subjectMatches,
          followers,
          signature: JSON.stringify([
            signature(row, output),
            memberKeys.get(row.id) ?? [],
            subjectMatches,
            followers,
            followCountHealth ?? null,
          ]),
        });
      }
      return {
        owners,
        topology,
        ...(followCountHealth ? { followCountHealth } : {}),
        rows: observed,
      };
    } finally {
      if (ownedTime) releaseOperationalTime(ownedTime);
    }
  });
}

function card(
  observed: Observed,
  presentation: Omit<CollectionPresentation, 'coverMediaId'>,
  context: CollectionDiscoveryContext,
  disclosedCount: number | undefined,
): PublicCollectionDiscoverySummary {
  const { row, output } = observed;
  const common: Card = {
    ...presentation,
    ...context,
    kind: 'collection',
    id: row.id,
    destination: `/collections/${row.id}`,
    title: row.title,
    description: row.description,
    visibility: 'public',
    revision: row.revision,
    sourceGeneration: row.sourceGeneration,
  };
  if (row.membershipKind === 'dynamic') {
    if (!output) throw new Error('A dynamic discovery card requires actual native output authority');
    return { ...common, membershipKind: 'dynamic', outputGeneration: output.generation };
  }
  return {
    ...common,
    membershipKind: 'curated',
    type: COLLECTION_TYPE,
    subjectOwner: 'library',
    capabilities: collectionCapabilities(row.capabilities),
    memberCount:
      row.memberCount === 0 ? 0 : row.memberCount === observed.members.length ? (disclosedCount ?? null) : null,
    orderEpoch: row.orderEpoch,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

/** One deduplicated native batch, followed by fresh authority and version revalidation. The result
 * contains each still-readable identity at most once, in first-requested order. Unavailability
 * never returns a partial card list; legitimate missing/denied/withdrawn candidates are omitted.
 */
export async function readPublicCollectionDiscoverySummaries(
  dependencies: PublicCollectionDiscoveryDependencies,
  ids: readonly string[],
  context: PublicCollectionDiscoveryContext,
  query: CollectionDiscoveryQuery = {},
): Promise<PublicCollectionDiscoveryResult> {
  const admitted = request(ids, context);
  if (!admitted.ids.length)
    return {
      state: 'ready',
      summaries: [],
      operands: [],
      queryObservation: createHash('sha256')
        .update(JSON.stringify([admitted.context.partition, query]))
        .digest('hex'),
    };

  const result = await hydrate(dependencies, [admitted], query, false);
  return result.state === 'ready' ? result.groups.get(admitted.context.partition)! : result;
}

type Ready = Extract<PublicCollectionDiscoveryResult, { state: 'ready' }>;
type Unavailable = Extract<PublicCollectionDiscoveryResult, { state: 'unavailable' }>;
type Selection = { state: 'ready'; groups: ReadonlyMap<number, Ready> } | Unavailable;

/** One native Search selection. Never merge principals, queries, change observations or deadlines. */
export async function readCollectionDiscoverySelection(
  dependencies: PublicCollectionDiscoveryDependencies,
  groups: ReadonlyMap<number, readonly string[]>,
  context: Omit<PublicCollectionDiscoveryContext, 'partition'>,
  query: CollectionDiscoveryQuery = {},
): Promise<Selection> {
  if (!groups.size || groups.size > MAX_COLLECTION_DISCOVERY_SUMMARIES)
    throw new RangeError('Invalid Collection discovery selection');
  let remaining = MAX_COLLECTION_DISCOVERY_SUMMARIES;
  const admitted = [...groups].map(([partition, ids]) => {
    if (!Array.isArray(ids) || !ids.length || ids.length > remaining)
      throw new RangeError('Invalid Collection discovery selection');
    remaining -= ids.length;
    return request(ids, { ...context, partition });
  });
  return hydrate(dependencies, admitted, query, true);
}

async function hydrate(
  dependencies: PublicCollectionDiscoveryDependencies,
  selection: readonly ReturnType<typeof request>[],
  query: CollectionDiscoveryQuery,
  coLocated: boolean,
): Promise<Selection> {
  const unavailable = (reason: Unavailable['reason']): Unavailable => ({ state: 'unavailable', reason });
  const context = selection[0]!.context;
  const ids = selection.flatMap((group) => group.ids);
  const partitions = selection.map((group) => group.context.partition);
  const groups = new Map<number, Ready>();
  try {
    const observe = () => round(dependencies, ids, context, partitions, coLocated, query);
    const before = await observe();
    if (!before) {
      // No common topology proof. Preserve independent owner reads and their ordinary failure modes.
      for (const group of selection) {
        const result = await hydrate(dependencies, [group], query, false);
        if (result.state === 'unavailable') return result;
        groups.set(group.context.partition, result.groups.get(group.context.partition)!);
      }
      return { state: 'ready', groups };
    }
    const presentations = new Map<string, Omit<CollectionPresentation, 'coverMediaId'>>();
    // Content owns media permission/variant validation. Its capabilities and connections are
    // released before Library's final snapshot; no ordinary Collection read or query runs here.
    for (const [id, observed] of before.rows) {
      if (!observed.authority) continue;
      const cover =
        observed.row.coverMediaId === null
          ? null
          : await readablePresentationCover(dependencies, context.actor, observed.row.coverMediaId, context.deadline);
      presentations.set(id, collectionPresentation(observed.row, cover));
    }

    const foreign = dependencies.routeKey
      ? { ...dependencies, routeKey: dependencies.routeKey, deadline: context.deadline }
      : null;
    const sources = [...before.rows.values()]
      .filter((value) => value.authority)
      .map(({ row, output }) => ({ ...row, outputGeneration: output?.generation ?? null }));
    const members = new Map([...before.rows].map(([id, observed]) => [id, observed.members]));
    const curators = await prepareDiscoveryCurators(
      foreign,
      sources,
      context.languages ?? [],
      before.topology !== null,
      query.curatorAccountId,
    );
    const contexts = new Map<number, Awaited<ReturnType<typeof prepareCollectionDiscoveryContext>>>();
    const byPartition = Map.groupBy(sources, (row) => partitionOf(row.route));
    for (const partition of partitions) {
      contexts.set(
        partition,
        await prepareCollectionDiscoveryContext(
          foreign,
          byPartition.get(partition) ?? [],
          members,
          curators.values,
          context.languages,
          query,
        ),
      );
    }
    const final = await observe();
    if (
      !final ||
      before.topology !== final.topology ||
      JSON.stringify(before.followCountHealth ?? null) !== JSON.stringify(final.followCountHealth ?? null)
    )
      return unavailable('changed');
    for (const partition of partitions) {
      const originalOwner = before.owners.get(partition)!;
      const owner = final.owners.get(partition)!;
      if (
        originalOwner.epoch !== owner.epoch ||
        originalOwner.node !== owner.node ||
        originalOwner.position !== owner.position
      )
        return unavailable('changed');
    }
    if (!(await curators.current())) return unavailable('changed');
    for (const admitted of selection) {
      const partition = admitted.context.partition;
      const owner = final.owners.get(partition)!;
      const publicContext = contexts.get(partition)!;
      if (!(await publicContext.current())) return unavailable('changed');
      const summaries: PublicCollectionDiscoverySummary[] = [];
      const operands: PublicCollectionDiscoveryOperand[] = [];
      for (const id of admitted.ids) {
        const current = final.rows.get(id);
        // Current withdrawal/denial wins, even when the earlier observation was unavailable.
        if (!current) continue;
        const original = before.rows.get(id);
        if (!original) continue; // Newly public candidates can be picked up by the next request.
        if (!current.authority || !original.authority) return unavailable('native_authority');
        if (current.signature !== original.signature) return unavailable('changed');
        summaries.push(
          card(current, presentations.get(id)!, publicContext.values.get(id)!, publicContext.disclosedCounts.get(id)),
        );
        operands.push(
          operand(
            current,
            publicContext.values.get(id)!.curator,
            query,
            publicContext.queryCurator,
            publicContext.querySubject,
          ),
        );
      }
      requireAccessDeadline(admitted.context.deadline);
      const queryObservation = createHash('sha256')
        .update(
          JSON.stringify({
            partition,
            epoch: owner.epoch,
            node: owner.node,
            position: owner.position.toString(),
            context: publicContext.observation,
            query,
            followCountHealth: final.followCountHealth ?? null,
            rows: admitted.ids.flatMap((id) => {
              const row = final.rows.get(id);
              return row ? [[id, row.signature]] : [];
            }),
            operands,
          }),
        )
        .digest('hex');
      groups.set(partition, { state: 'ready', summaries, operands, queryObservation });
    }
    return { state: 'ready', groups };
  } catch (error) {
    if (error instanceof AccessUnavailableError)
      return unavailable(error.reason === 'deadline' ? 'deadline' : 'access');
    if (error instanceof CommandUnavailableError) return unavailable('partition');
    // SQL, media, programming and unrelated infrastructure failures remain observable to callers.
    throw error;
  }
}
