/** Public, bounded context for a native Collection card. No saved query or personal facts. */
import {
  isCatalogueTarget,
  memberTarget,
  resourceKey,
  type CollectionTarget,
  type ResourceSummary,
} from '@rezics/operations/resource';
import type { ResourceReader } from '../resource/reader.ts';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readAccountDiscoverySummaries } from './access-port.ts';
import type { AccessClient } from '../request/access.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import type { SummaryReaderDependencies, SubjectSummary } from '../semantic/summaries.ts';
import type {
  CollectionDiscoveryContext,
  CollectionCurator,
  CollectionPreview,
  CollectionPreviewMember,
} from './contract/index.ts';
export type {
  CollectionDiscoveryContext,
  CollectionCurator,
  CollectionPreview,
  CollectionPreviewMember,
} from './contract/index.ts';

export const COLLECTION_PREVIEW_SIZE = 3;
export const COLLECTION_PREVIEW_EXAMINED = COLLECTION_PREVIEW_SIZE + 1;
export type DiscoveryMemberKey = Readonly<{ id: string; target: CollectionTarget }>;
export type ContextSource = Readonly<{
  id: string;
  route: number;
  curatorAccountId: string | null;
  membershipKind: string;
  outputGeneration: string | null;
}>;
export type CollectionDiscoveryContextFilters = Readonly<{
  subjectId?: string;
  curatorAccountId?: string;
}>;
type AccountSummary = NonNullable<
  Awaited<ReturnType<typeof readAccountDiscoverySummaries>> extends Map<string, infer Value> ? Value : never
>;
type PublicContextDependencies = Omit<SummaryReaderDependencies, 'actor'> & { readResources?: ResourceReader };

/** Share curator reads only within one native page. The closing observation always calls Access again. */
export async function prepareDiscoveryCurators(
  dependencies: PublicContextDependencies | null,
  sources: readonly ContextSource[],
  languages: readonly string[],
  coLocatedHomes: boolean,
  filter?: string,
) {
  const ids = [
    ...new Set([
      ...sources.flatMap((source) => (source.curatorAccountId ? [source.curatorAccountId] : [])),
      ...(filter ? [filter] : []),
    ]),
  ];
  const observe = async () => {
    const result = new Map<string, AccountSummary | null>();
    if (!dependencies) return result;
    // The queried curator can add one identity beyond a full hundred Collections.
    for (let offset = 0; offset < ids.length; offset += 100) {
      const summaries = await readAccountDiscoverySummaries(
        { ...dependencies, actor: { kind: 'anonymous' } },
        ids.slice(offset, offset + 100),
        { languages, ...(coLocatedHomes && { coLocatedHomes: true as const }) },
      );
      for (const [id, value] of summaries) result.set(id, value);
    }
    return result;
  };
  const values = await observe();
  return { values, current: async () => isDeepStrictEqual(values, await observe()) };
}

function disclosedCurator(
  account: AccountSummary | null,
  unavailableReason: 'deidentified' | 'withheld',
): CollectionCurator {
  return account
    ? {
        state: 'available',
        id: account.id,
        label: (account.displayName || (account.handle ? `@${account.handle}` : null))?.slice(0, 160) ?? null,
        destination:
          account.handle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(account.handle) ? `/@${account.handle}` : null,
      }
    : { state: 'unavailable', reason: unavailableReason };
}

/** Two input-bounded statements, each with an indexed lateral LIMIT 4 per full Collection key.
 * Curated occurrences keep their native order; dynamic rows use only the selected published output.
 */
export async function readDiscoveryMemberKeys(
  client: AccessClient,
  sources: readonly ContextSource[],
): Promise<ReadonlyMap<string, readonly DiscoveryMemberKey[]>> {
  const result = new Map<string, DiscoveryMemberKey[]>(sources.map(({ id }) => [id, []]));
  for (const kind of ['curated', 'dynamic'] as const) {
    const selected = sources.filter(
      (row) => row.membershipKind === kind && (kind === 'curated' || row.outputGeneration),
    );
    if (!selected.length) continue;
    const rows = await client.query<{ collectionId: string; id: string; targetFamily: string; targetId: string }>(
      kind === 'curated'
        ? `SELECT requested.id::text AS "collectionId", member.id, member."targetFamily", member."targetId"
           FROM unnest($1::integer[], $2::uuid[]) WITH ORDINALITY requested(route, id, position)
           CROSS JOIN LATERAL (
             SELECT member_id::text AS id, target_family AS "targetFamily", target_id::text AS "targetId", ordinal_key
             FROM library.collection_member
             WHERE route=requested.route AND collection_id=requested.id AND deletion_id IS NULL
             ORDER BY ordinal_key, member_id LIMIT 4
           ) member ORDER BY requested.position, member.ordinal_key, member.id`
        : `SELECT requested.id::text AS "collectionId", member.id, member."targetFamily", member."targetId"
           FROM unnest($1::integer[], $2::uuid[], $3::uuid[]) WITH ORDINALITY requested(route, id, generation, position)
           CROSS JOIN LATERAL (
             SELECT subject_id::text AS id, 'subject' AS "targetFamily", subject_id::text AS "targetId"
             FROM library.collection_source_output_member
             WHERE route=requested.route AND collection_id=requested.id AND generation=requested.generation
             ORDER BY subject_id LIMIT 4
           ) member ORDER BY requested.position, member.id`,
      kind === 'curated'
        ? [selected.map((row) => row.route), selected.map((row) => row.id)]
        : [
            selected.map((row) => row.route),
            selected.map((row) => row.id),
            selected.map((row) => row.outputGeneration),
          ],
    );
    for (const row of rows.rows) {
      const members = result.get(row.collectionId);
      if (!members || members.length >= COLLECTION_PREVIEW_EXAMINED)
        throw new Error('Collection preview exceeded its native bound');
      members.push({ id: row.id, target: memberTarget(row) });
    }
  }
  return result;
}

/** Indexed exact-Subject probes for a query operand; this never reads or materializes a Collection's members. */
export async function readDiscoverySubjectMembership(
  client: AccessClient,
  sources: readonly ContextSource[],
  subjectId: string,
): Promise<ReadonlyMap<string, boolean>> {
  const result = new Map(sources.map(({ id }) => [id, false]));
  for (const kind of ['curated', 'dynamic'] as const) {
    const selected = sources.filter(
      (row) => row.membershipKind === kind && (kind === 'curated' || row.outputGeneration !== null),
    );
    if (!selected.length) continue;
    const rows = await client.query<{ collectionId: string; matched: boolean }>(
      kind === 'curated'
        ? `SELECT requested.id::text AS "collectionId",
             EXISTS(SELECT 1 FROM library.collection_member member
                    WHERE member.route=requested.route AND member.collection_id=requested.id
                      AND member.subject_id=$3 AND member.deletion_id IS NULL) AS matched
           FROM unnest($1::integer[], $2::uuid[]) requested(route,id)`
        : `SELECT requested.id::text AS "collectionId",
             EXISTS(SELECT 1 FROM library.collection_source_output_member member
                    WHERE member.route=requested.route AND member.collection_id=requested.id
                      AND member.generation=requested.generation AND member.subject_id=$4) AS matched
           FROM unnest($1::integer[], $2::uuid[], $3::uuid[]) requested(route,id,generation)`,
      kind === 'curated'
        ? [selected.map((row) => row.route), selected.map((row) => row.id), subjectId]
        : [
            selected.map((row) => row.route),
            selected.map((row) => row.id),
            selected.map((row) => row.outputGeneration),
            subjectId,
          ],
    );
    for (const row of rows.rows) result.set(row.collectionId, row.matched);
  }
  return result;
}

/** Withhold optional context if the native foreign projection is not installed. */
export async function prepareCollectionDiscoveryContext(
  dependencies: PublicContextDependencies | null,
  sources: readonly ContextSource[],
  members: ReadonlyMap<string, readonly DiscoveryMemberKey[]>,
  pageCurators: ReadonlyMap<string, AccountSummary | null>,
  languages: readonly string[] = [],
  filters: CollectionDiscoveryContextFilters = {},
): Promise<
  Readonly<{
    values: ReadonlyMap<string, CollectionDiscoveryContext>;
    disclosedCounts: ReadonlyMap<string, number>;
    queryCurator?: CollectionCurator | null;
    querySubject?: SubjectSummary | null;
    observation: string;
    current: () => Promise<boolean>;
  }>
> {
  const disclosedCounts = new Map<string, number>();
  const unavailable = new Map(
    sources.map((source) => [
      source.id,
      {
        curator: {
          state: 'unavailable',
          reason: source.curatorAccountId === null ? 'deidentified' : 'native_projection',
        },
        preview: { state: 'unavailable' },
      } satisfies CollectionDiscoveryContext,
    ]),
  );
  if (!dependencies)
    return {
      values: unavailable,
      disclosedCounts,
      ...(filters.curatorAccountId ? { queryCurator: null } : {}),
      ...(filters.subjectId ? { querySubject: null } : {}),
      observation: 'unavailable',
      current: async () => true,
    };
  // Public cards always use anonymous disclosure, independent of a signed-in reader's grants.
  const deps = { ...dependencies, actor: { kind: 'anonymous' } as const };
  const curatorIds = [
    ...new Set([
      ...sources.flatMap((source) => (source.curatorAccountId ? [source.curatorAccountId] : [])),
      ...(filters.curatorAccountId ? [filters.curatorAccountId] : []),
    ]),
  ];
  // An unrelated home can disappear between Search selection and recheck.
  const curators = new Map(curatorIds.map((id) => [id, pageCurators.get(id) ?? null]));
  const targets = sources.flatMap(({ id }) => (members.get(id) ?? []).map(({ target }) => target));
  const resources = [
    ...new Map(
      targets.filter((target) => !isCatalogueTarget(target)).map((target) => [resourceKey(target), target]),
    ).values(),
  ];
  const readPublicResources = async () => {
    const summaries = new Map<string, ResourceSummary | null>();
    if (!deps.readResources) return summaries;
    for (let offset = 0; offset < resources.length; offset += 100) {
      const batch = resources.slice(offset, offset + 100);
      const rows = await deps.readResources(deps.actor, batch, deps.deadline, 'public');
      for (const [i, target] of batch.entries()) {
        const row = rows[i];
        // Public cards never carry private Post attribution.
        summaries.set(
          resourceKey(target),
          row
            ? {
                ...target,
                title: row.title?.slice(0, 160) ?? null,
                ...(row.threadId ? { threadId: row.threadId } : {}),
              }
            : null,
        );
      }
    }
    return summaries;
  };
  const publicResources = await readPublicResources();
  const subjectIds = [
    ...new Set([
      ...targets.filter(isCatalogueTarget).map((target) => target.id),
      ...(filters.subjectId ? [filters.subjectId] : []),
    ]),
  ];
  const observations: Awaited<ReturnType<typeof readSubjectSummaryObservation>>[] = [];
  const subjects = new Map<string, SubjectSummary | null>();
  for (let offset = 0; offset < subjectIds.length; offset += 100) {
    const observation = await readSubjectSummaryObservation(deps, subjectIds.slice(offset, offset + 100), {
      languages,
    });
    observations.push(observation);
    for (const [id, summary] of observation.summaries) subjects.set(id, summary);
  }
  const observation = createHash('sha256')
    .update(
      JSON.stringify({
        curators: [...curators.entries()].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
        resources: [...publicResources],
        subjects: observations.flatMap((value) =>
          value.components.map(({ partition, epoch, position }) => [partition, epoch, position.toString()]),
        ),
      }),
    )
    .digest('hex');
  const values = new Map<string, CollectionDiscoveryContext>();
  for (const source of sources) {
    const account = source.curatorAccountId ? curators.get(source.curatorAccountId) : null;
    const curator = disclosedCurator(account ?? null, source.curatorAccountId === null ? 'deidentified' : 'withheld');
    const raw = members.get(source.id) ?? [];
    let disclosed = 0;
    const admitted = raw.flatMap((member): CollectionPreviewMember[] => {
      if (!isCatalogueTarget(member.target)) {
        const resource = publicResources.get(resourceKey(member.target));
        if (!resource) return [];
        disclosed++;
        return [{ id: member.id, resource }];
      }
      const subject = subjects.get(member.target.id);
      if (!subject) return [];
      disclosed++;
      if (subject.type.length > 256 || subject.types.length > 32 || subject.types.some((type) => type.length > 256))
        return [];
      return [
        {
          id: member.id,
          subject: {
            id: subject.id,
            type: subject.type,
            types: [...subject.types],
            label: subject.label ? { ...subject.label, value: subject.label.value.slice(0, 160) } : null,
          },
        },
      ];
    });
    const missingReader = !deps.readResources && raw.some(({ target }) => !isCatalogueTarget(target));
    if (!missingReader) disclosedCounts.set(source.id, disclosed);
    const preview: CollectionPreview = missingReader
      ? { state: 'unavailable' }
      : raw.length === 0
        ? { state: 'empty' }
        : admitted.length === 0
          ? { state: 'withheld' }
          : {
              state: 'available',
              members: admitted.slice(0, COLLECTION_PREVIEW_SIZE),
              partial: admitted.length < raw.length,
              truncated: admitted.length > COLLECTION_PREVIEW_SIZE,
            };
    const value = { curator, preview };
    values.set(
      source.id,
      Buffer.byteLength(JSON.stringify(value)) <= 4096 ? value : { curator, preview: { state: 'unavailable' } },
    );
  }
  return {
    values,
    disclosedCounts,
    ...(filters.curatorAccountId
      ? { queryCurator: disclosedCurator(curators.get(filters.curatorAccountId) ?? null, 'withheld') }
      : {}),
    ...(filters.subjectId ? { querySubject: subjects.get(filters.subjectId) ?? null } : {}),
    observation,
    current: async () => {
      for (const observation of observations) if (!(await observation.current())) return false;
      return isDeepStrictEqual(publicResources, await readPublicResources());
    },
  };
}
