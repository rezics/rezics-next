import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import {
  HOSTED_PAGE_LIMIT,
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedDependencies,
} from './hosted-chapters-model.ts';
import pageSql from './hosted-catalogue-subject-page.sql';
import threadSql from './hosted-catalogue-subject-thread.sql';
import { hostedSubjectCursorBinding } from './hosted-catalogue-subject-cursor.ts';
import {
  hostedSubjectPageLimit,
  type HostedSubjectCatalogueItem,
  type HostedSubjectCataloguePage,
  type HostedSubjectCatalogueQuery,
} from './hosted-catalogue-subject-model.ts';
import {
  currentManuscriptAssociation,
  hostedSubjectCandidate,
  type HostedSubjectCandidate,
} from './hosted-reading-association.ts';

export type {
  HostedSubjectCatalogueItem,
  HostedSubjectCataloguePage,
  HostedSubjectCatalogueQuery,
  HostedSubjectCatalogueRow,
} from './hosted-catalogue-subject-model.ts';
export { hostedSubjectPageLimit } from './hosted-catalogue-subject-model.ts';
export { hostedSubjectCursorBinding } from './hosted-catalogue-subject-cursor.ts';

const start = '00000000-0000-0000-0000-000000000000';
// Source kind 0 names a manuscript Book, 1 names a Thread of Post catalogues.
type Source = { source_id: string | null; source_kind: number | null; via_thread: boolean | null };
type Frontier = { sourceId: string; kind: number; afterCatalogue: string };

async function readSubjectCursor(deps: HostedDependencies, binding: ListCursorBinding, token: string | undefined) {
  if (token === undefined) return null;
  const now = deps.clock().getTime();
  const decoded = await decodeListCursor(deps.tokens, binding, token, new Date(now));
  if (!decoded.ok || decoded.after.length !== 4) throw new InvalidHostedCursorError();
  const [sourceId, kind, afterCatalogue, issuedAt] = decoded.after;
  if (
    typeof sourceId !== 'string' ||
    routeOf(sourceId) === null ||
    (kind !== 0 && kind !== 1) ||
    typeof afterCatalogue !== 'string' ||
    (afterCatalogue !== start && (kind !== 1 || routeOf(afterCatalogue) !== routeOf(sourceId))) ||
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    issuedAt > now + 60_000 ||
    now - issuedAt > 15 * 60_000
  )
    throw new InvalidHostedCursorError();
  return { sourceId, kind, afterCatalogue, issuedAt, epoch: decoded.epoch };
}

async function currentPost(
  deps: HostedDependencies,
  row: HostedSubjectCandidate,
  context: ReadContext,
  threadId: string,
) {
  const observation: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  const initial = await readPostMetadata(deps, threadId, row.catalogue_id, context, undefined, (current) => {
    observation.current = current;
  });
  const matches = ({ value, anchor }: typeof initial) =>
    value?.visibility === 'published' &&
    value.revisionId === row.opening_revision_id &&
    anchor.partition.partitionNo === partitionOf(row.route) &&
    anchor.epoch === row.epoch;
  if (!observation.current || !matches(initial)) return null;
  const final = await observation.current(async (client) => {
    const current = await hostedCatalogue(client, row.catalogue_id);
    if (current?.thread_id !== threadId || current.publication_id !== row.publication_id)
      throw new ContentNotFoundError();
  });
  return matches(final) ? final : null;
}

async function discloseCatalogue(
  deps: HostedDependencies,
  subjectId: string,
  row: HostedSubjectCandidate,
  context: ReadContext,
  includeTitle: boolean,
): Promise<{ item: HostedSubjectCatalogueItem; anchor: AnchoredPosition } | null> {
  try {
    const final =
      row.thread_id === null
        ? await currentManuscriptAssociation(deps, row, context, subjectId)
        : await currentPost(deps, row, context, row.thread_id);
    if (!final?.value) return null;
    return {
      item: {
        catalogueId: row.catalogue_id,
        revisionId: row.publication_id,
        kind: 'publication',
        sourceRevisionId: row.source_revision_id,
        threadId: row.thread_id,
        ...(includeTitle && final.value.title !== null ? { title: final.value.title } : {}),
      },
      anchor: final.anchor,
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

/** Select raw Book keys before disclosure. The frontier names the first
 * unconsumed source, including the position inside a multi-Book Thread. */
async function selectCandidates(
  deps: HostedDependencies,
  subjectId: string,
  context: ReadContext,
  sources: readonly Source[],
  cursor: Frontier | null,
  limit: number,
) {
  const candidates: HostedSubjectCandidate[] = [];
  let inspected = 0;
  for (const [index, source] of sources.entries()) {
    const { source_id: sourceId, source_kind: kind } = source;
    if (sourceId === null || (kind !== 0 && kind !== 1)) throw new Error('Invalid Subject catalogue source');
    let afterCatalogue = cursor?.sourceId === sourceId && cursor.kind === kind ? cursor.afterCatalogue : start;
    const route = routeOf(sourceId);
    if (route === null) continue;
    if (index === HOSTED_PAGE_LIMIT || inspected === HOSTED_PAGE_LIMIT)
      return { candidates, next: { sourceId, kind, afterCatalogue } };
    const keys =
      kind === 0
        ? [{ catalogue_id: sourceId }]
        : (
            await snapshot(deps, sourceId, context, (client) =>
              threadSql.run(client, {
                route,
                thread_id: sourceId,
                after_id: afterCatalogue,
                limit: HOSTED_PAGE_LIMIT + 1 - inspected,
              }),
            )
          ).value;
    for (const { catalogue_id: catalogueId } of keys) {
      if (inspected === HOSTED_PAGE_LIMIT) return { candidates, next: { sourceId, kind, afterCatalogue } };
      inspected++;
      const row = await hostedSubjectCandidate(deps, subjectId, catalogueId, context);
      if (row && row.thread_id === (kind === 0 ? null : sourceId) && (row.direct || source.via_thread)) {
        if (candidates.length === limit) return { candidates, next: { sourceId, kind, afterCatalogue } };
        candidates.push(row);
      }
      afterCatalogue = catalogueId;
    }
  }
  return { candidates, next: null };
}

export async function listHostedCataloguesForSubject(
  deps: HostedDependencies,
  subjectId: string,
  query: HostedSubjectCatalogueQuery,
  context: ReadContext,
): Promise<{ value: HostedSubjectCataloguePage; anchors: AnchoredPosition[] }> {
  const route = routeOf(subjectId);
  if (route === null) throw new InvalidHostedStructureError('Invalid subject selector');
  const limit = hostedSubjectPageLimit(query.limit);
  if (limit < 0) throw new InvalidHostedStructureError();
  const includeTitle = query.includeTitle === '1';
  const binding = hostedSubjectCursorBinding(subjectId, context, limit, includeTitle);
  const cursor = await readSubjectCursor(deps, binding, query.cursor);
  // Anonymous list tokens omit a timestamp. Carry the first issue time through every page.
  const issuedAt = cursor?.issuedAt ?? deps.clock().getTime();
  const selected = await snapshot(deps, subjectId, context, (client) =>
    pageSql.run(client, {
      route,
      subject_id: subjectId,
      after_id: cursor?.sourceId ?? start,
      after_kind: cursor?.kind ?? 0,
      limit: HOSTED_PAGE_LIMIT + 1,
    }),
  );
  if (cursor && cursor.epoch !== selected.anchor.epoch) throw new InvalidHostedCursorError();
  const anchors: AnchoredPosition[] = [selected.anchor];
  const { candidates, next } = await selectCandidates(deps, subjectId, context, selected.value, cursor, limit);
  const items: HostedSubjectCatalogueItem[] = [];
  for (const row of candidates) {
    const disclosed = await discloseCatalogue(deps, subjectId, row, context, includeTitle);
    if (!disclosed) continue;
    items.push(disclosed.item);
    anchors.push(disclosed.anchor);
  }
  const nextCursor = next
    ? await encodeListCursor(
        deps.tokens,
        binding,
        { epoch: selected.anchor.epoch, after: [next.sourceId, next.kind, next.afterCatalogue, issuedAt] },
        new Date(issuedAt),
      )
    : null;
  return { value: { subjectId, items, nextCursor }, anchors };
}

export { HOSTED_PAGE_LIMIT as HOSTED_SUBJECT_PAGE_LIMIT } from './hosted-chapters-limits.ts';
