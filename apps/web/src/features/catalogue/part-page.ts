import type { KernelClient, SubjectRead, SubjectMembersResponse } from '@rezics/client';
import { collectionProfile, isCollectionMembership, type Release } from '@rezics/definitions/contract';
import { isCatalogueTarget } from '@rezics/operations/resource';
import { albumUuid as uuid } from './contract/album';
import type { PartRow, PartStream } from './work-parts';

const rowBytes = 128 * 1024;
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
type PartPage =
  | { ok: false; status: number }
  | {
      ok: true;
      rows: PartRow[];
      count?: SubjectMembersResponse['count'];
      next: string | null;
      caughtUp: boolean;
      session?: string;
    };

function related(values: SubjectMembersResponse['members'][number]['related']): SubjectRead['related'] {
  return Object.fromEntries(
    Object.entries(values ?? {})
      .filter(([id, summary]) => summary.id === id)
      .map(([id, summary]) => [
        id,
        {
          type: summary.type,
          labels: summary.label ? { [summary.label.language]: summary.label.value } : {},
        },
      ]),
  );
}

/** Resolve a declared stream once. An unavailable membership page cannot fall through to an
 * unrelated property or authority. Editors may also inspect ordinary, unordered relations. */
export async function readPartPage(
  client: KernelClient,
  release: Pick<Release, 'types' | 'properties'>,
  subject: SubjectRead['subject'],
  stream: PartStream,
  language: string,
  limit: number,
  cursor?: string,
  headers?: Record<string, string>,
): Promise<PartPage> {
  const { id, context, type, revision } = subject;
  const { property, direction } = stream;
  const endpoint = client.subjects({ id });
  const query = { property, context, language, limit, ...(cursor ? { cursor } : {}) };
  const options = { ...(headers ? { headers } : {}), fetch: { redirect: 'manual' as const } };
  const membership = collectionProfile(release, type) && isCollectionMembership(release, type, property, direction);
  const response = membership
    ? await endpoint.members.get({ ...options, query: { ...query, direction } })
    : direction === 'forward'
      ? await endpoint.relations.get({ ...options, query })
      : await endpoint.links.get({ ...options, query });
  if (response.status !== 200 || !response.data) return { ok: false, status: response.status };
  const page = response.data;
  const invalid = { ok: false, status: 502 } as const;
  if (
    !!membership !== 'members' in page ||
    !page.freshness ||
    ('partial' in page && page.partial) ||
    (page.next !== null &&
      (typeof page.next !== 'string' || !page.next || page.next.length > 4096 || page.next === cursor))
  )
    return invalid;
  const raw = 'members' in page ? page.members : 'relations' in page ? page.relations : page.links;
  if (raw.length > limit || bytes(page) > limit * rowBytes + 64 * 1024 || raw.some((row) => bytes(row) > rowBytes))
    return invalid;
  const rows: PartRow[] = [];
  if ('members' in page) {
    const list = page.collection;
    if (
      list.subjectOwner ||
      list.id !== id ||
      list.type !== type ||
      list.revision !== revision ||
      list.property !== property ||
      list.direction !== direction ||
      list.context !== context
    )
      return invalid;
    for (const member of page.members) {
      if (
        !member.statement ||
        (direction === 'forward' && member.holder !== id) ||
        (member.target && !isCatalogueTarget(member.target)) ||
        (direction === 'inverse' && member.target?.id !== member.holder) ||
        (member.summary && member.target?.id !== member.summary.id)
      )
        return invalid;
      rows.push({
        holder: member.holder,
        statementId: member.id,
        statement: member.statement,
        summary: member.summary,
        related: related(member.related),
      });
    }
  } else if ('relations' in page && direction === 'forward') {
    for (const row of page.relations)
      rows.push({
        holder: id,
        statementId: row.statement.id,
        statement: row.statement,
        summary: row.summary,
        related: related(row.related),
      });
  } else if ('links' in page && direction === 'inverse') {
    for (const row of page.links) {
      if (row.property !== property) return invalid;
      rows.push({
        holder: row.subject,
        statementId: row.statement,
        ...(row.assertion ? { statement: row.assertion } : {}),
        summary: row.summary,
        related: related(row.related),
      });
    }
  } else return invalid;
  const seen = new Set<string>();
  for (const row of rows) {
    const key = row.holder + '/' + row.statementId;
    if (
      seen.has(key) ||
      !uuid.test(row.holder) ||
      !uuid.test(row.statementId) ||
      (row.statement && (row.statement.id !== row.statementId || row.statement.property.id !== property)) ||
      (row.summary &&
        (!uuid.test(row.summary.id) ||
          (direction === 'inverse'
            ? row.summary.id !== row.holder
            : row.statement?.value.type !== 'value' || row.statement.value.content !== row.summary.id))) ||
      (direction === 'inverse' &&
        row.statement &&
        (row.statement.value.type !== 'value' || row.statement.value.content !== id))
    )
      return invalid;
    seen.add(key);
  }
  const session = new Headers(response.headers).get('rezics-session-token');
  return {
    ok: true,
    rows,
    next: page.next,
    ...(page.count ? { count: page.count } : {}),
    caughtUp: page.freshness.caught_up,
    ...(session ? { session } : {}),
  };
}
