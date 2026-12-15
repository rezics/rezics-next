import type { Partition } from '../partition/partition.ts';
/** Public visible-subject type and label reads for Access identity presentation. */
import type { Pool, PoolClient } from 'pg';
import { chooseLabel, languageRanges } from '@rezics/definitions';
import { preparedStatementClient } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import readLabelsStatement from './read-labels.sql';
import readLinkTargetNamesStatement from './read-link-target-names.sql';
import readTypesStatement from './read-item-types.sql';
import readSubjectStatesStatement from './subject-summary-states.sql';

const BATCH_LIMIT = 256;

type Queryable = Pick<Pool | PoolClient, 'query'>;

export type ItemTypeDetails = {
  type: string;
  agentAccountId: string | null;
  agentVerified: boolean;
};

function listed<T>(result: T[] | T | null): T[] {
  if (result == null) return [];
  return Array.isArray(result) ? result : [result];
}

function assertBatch(ids: readonly string[], message: string): void {
  if (ids.length > BATCH_LIMIT) throw new TypeError(message);
}

function groupsOf(ids: readonly string[]): Map<number, string[]> {
  const groups = new Map<number, string[]>();
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const route = routeOf(id);
    if (route === null) continue;
    const partition = partitionOf(route);
    const group = groups.get(partition) ?? [];
    group.push(id);
    groups.set(partition, group);
  }
  return groups;
}

/** Unlocalized projection keys use the shared label rule without reader or original-language preferences. */
export function subjectLabel(labels: Record<string, string>, language?: string): string {
  return chooseLabel(labels, languageRanges(null, language))?.value ?? '';
}

export async function readItemDetails(
  client: Queryable,
  ids: readonly string[],
): Promise<Map<string, ItemTypeDetails>> {
  if (ids.length > BATCH_LIMIT + 1) throw new TypeError('An item type and account agent check accepts at most 257 ids');
  return readWriteItemDetails(client, ids);
}

/** The validated write can name more targets than one native home read accepts. */
export async function readWriteItemDetails(
  client: Queryable,
  ids: readonly string[],
): Promise<Map<string, ItemTypeDetails>> {
  const details = new Map<string, ItemTypeDetails>();
  for (const [partition, subjectIds] of groupsOf(ids)) {
    for (let offset = 0; offset < subjectIds.length; offset += BATCH_LIMIT) {
      const chunk = subjectIds.length <= BATCH_LIMIT ? subjectIds : subjectIds.slice(offset, offset + BATCH_LIMIT);
      const result = (await readTypesStatement.run(client, {
        partition_no: partition,
        routes: chunk.map((id) => routeOf(id)!),
        subject_ids: chunk,
      })) as
        | { id: string; type: string; agent_account_id: string | null; agent_verified: boolean }[]
        | { id: string; type: string; agent_account_id: string | null; agent_verified: boolean }
        | null;
      const rows = result == null ? [] : Array.isArray(result) ? result : [result];
      for (const row of rows)
        details.set(row.id, {
          type: row.type,
          agentAccountId: row.agent_account_id,
          agentVerified: row.agent_verified,
        });
    }
  }
  return details;
}

export async function readItemTypes(client: Queryable, ids: readonly string[]): Promise<Map<string, string>> {
  assertBatch(ids, 'An item type check accepts at most 256 ids');
  const details = await readItemDetails(client, ids);
  return new Map([...details].map(([id, detail]) => [id, detail.type]));
}

type LinkTargetName = { type: string; labels: Record<string, string> };

/** A named link target supplies its visible type and ordering labels on the same owner read. */
export async function readLinkTargetNames(client: Queryable, ids: readonly string[]) {
  assertBatch(ids, 'A link target name check accepts at most 256 ids');
  const targets = new Map<string, LinkTargetName>();
  await Promise.all(
    [...groupsOf(ids)].map(async ([partition, group]) => {
      type Row = LinkTargetName & { id: string };
      const reader =
        group.length === 1
          ? preparedStatementClient(
              client,
              readLinkTargetNamesStatement['~standard'].query.text,
              'semantic_link_one_name_v1',
            )
          : client;
      const rows = listed(
        (await readLinkTargetNamesStatement.run(reader, {
          partition_no: partition,
          routes: group.map((id) => routeOf(id)!),
          subject_ids: group,
        })) as Row[] | Row | null,
      );
      for (const { id, type, labels } of rows) targets.set(id, { type, labels });
    }),
  );
  return targets;
}

export type SubjectPageState = {
  id: string;
  visibility: string;
  securityRevision: string;
  redirect: string | null;
  revision: number;
};

/** Current native identity and revision fences for one display-home batch. */
export async function readSubjectPageStates(
  client: Queryable,
  home: number,
  ids: readonly string[],
): Promise<SubjectPageState[]> {
  if (!ids.length) return [];
  assertBatch(ids, 'A page-state batch accepts at most 256 ids');
  return listed(
    await readSubjectStatesStatement.run(client, {
      first_home: home,
      last_home: home,
      routes: ids.map((id) => routeOf(id)!),
      subject_ids: [...ids],
    }),
  ) as SubjectPageState[];
}

export async function readLabels(
  pool: Queryable,
  ids: readonly string[],
  currentHomes?: ReadonlyMap<number, Partition>,
): Promise<Map<string, Record<string, string>>> {
  assertBatch(ids, 'A label fill accepts at most 256 ids');
  const labels = new Map<string, Record<string, string>>();
  const groups = groupsOf(ids);
  const homes = [...groups.keys()];
  if (!homes.length) return labels;
  // A caller with an active, same-snapshot partition map can seek each exact (route,id)
  // on the same node. Other callers keep the individual logical-home bounds.
  const destination = currentHomes?.get(homes[0]!)?.node;
  const together =
    currentHomes &&
    destination &&
    homes.every((home) => {
      const owner = currentHomes.get(home);
      return owner?.writeState === 'active' && owner.movedTo === null && owner.node === destination;
    });
  const batches = together
    ? [{ ids: [...groups.values()].flat(), first: Math.min(...homes), last: Math.max(...homes) }]
    : homes.map((home) => ({ ids: groups.get(home)!, first: home, last: home }));
  await Promise.all(
    batches.map(async (batch) => {
      const rows = listed(
        (await readLabelsStatement.run(pool, {
          first_home: batch.first,
          last_home: batch.last,
          routes: batch.ids.map((id) => routeOf(id)!),
          subject_ids: batch.ids,
        })) as { id: string; labels: Record<string, string> }[] | { id: string; labels: Record<string, string> } | null,
      );
      for (const row of rows) labels.set(row.id, row.labels ?? {});
    }),
  );
  return labels;
}

export async function readPublicSubject(
  client: Queryable,
  subjectId: string,
  unverifiedOwnerId?: string,
): Promise<{ id: string; label: string; type: string } | null> {
  const [labels, details] = await Promise.all([readLabels(client, [subjectId]), readItemDetails(client, [subjectId])]);
  const subject = details.get(subjectId);
  if (!subject) return null;
  const labelSet = labels.get(subjectId);
  const label = labelSet ? subjectLabel(labelSet) : '';
  if (unverifiedOwnerId !== undefined) {
    // A visible graph agent remains addressable while its replaceable display label is absent.
    if (subject.agentAccountId !== unverifiedOwnerId || subject.agentVerified) return null;
  } else if (!label) {
    return null;
  }
  return { id: subjectId, label, type: subject.type };
}
