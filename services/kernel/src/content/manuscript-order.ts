import type { CommandTransaction } from '../command/command.ts';
import type { AccessClient, Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { RevisionPreconditionError } from './commands.ts';
import { readHostedCursor, writeHostedCursor } from './hosted-chapters-cursor.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedDependencies,
  type OrderedHostedPlacement,
} from './hosted-chapters-model.ts';
import { pageVersionedHostedPlacements, readVersionedHostedPlacement } from './hosted-chapters-version-reads.ts';
import { hostedTargetKey } from './hosted-target.ts';
import { commitHostedVersionDraftMoveInTransaction } from './hosted-version-draft-edit-command.ts';
import { createHostedVersionDraftMoveNativeAdapter } from './hosted-version-draft-native.ts';
import { resolveHostedDraftPointSnapshot } from './hosted-version-draft-write.ts';
import { readManuscriptChapterSources } from './manuscript-disclosure.ts';
import { lockManuscript } from './manuscript-store.ts';
import { snapshot } from './reads.ts';

export type OrderSwap = { firstOccurrenceId: string; secondOccurrenceId: string };
export type OrderQuery = { cursor?: string | undefined; focus?: string | undefined };

function chapter(row: OrderedHostedPlacement, catalogueId: string) {
  if (row.kind !== 'chapter' || !row.title || !('documentId' in row.target)) return null;
  const target = row.target;
  return target.catalogueId === catalogueId && target.documentId !== catalogueId ? target : null;
}

// Establish adjacency on the unfiltered outline. A hidden slot must never join
// its neighbours. Only the placement label belongs to this delegation.
export async function orderItems(
  client: AccessClient,
  catalogueId: string,
  authorId: string,
  rows: readonly OrderedHostedPlacement[],
) {
  const targets = rows.map((row) => chapter(row, catalogueId));
  const documents = targets.filter((target) => target !== null);
  if (!documents.length) return [];
  const sources = await readManuscriptChapterSources(client, catalogueId, documents, authorId, false);
  const allowed = targets.map((target) => target !== null && sources.has(hostedTargetKey(target)));
  const pairs = rows.map((row, index) => {
    const next = rows[index + 1];
    return (
      !!next &&
      allowed[index] === true &&
      allowed[index + 1] === true &&
      row.parentId === next.parentId &&
      next.position === row.position + 1 &&
      next.ordinal === row.ordinal + 1 &&
      row.occurrenceId !== next.occurrenceId
    );
  });
  return rows.flatMap(({ occurrenceId, ordinal, title }, index) =>
    pairs[index] || pairs[index - 1] ? [{ occurrenceId, ordinal, title, canSwapNext: !!pairs[index] }] : [],
  );
}

/** The caller repeats the grant, structure and epoch checks before disclosing any labels. */
export async function orderWindow(
  deps: HostedDependencies,
  book: Resource,
  deadline: number,
  revisionId: string,
  etag: string,
  epoch: number,
  query: OrderQuery,
) {
  const { cursor, focus } = query;
  if (cursor !== undefined && focus !== undefined) throw new InvalidHostedStructureError();
  const binding = { operation: 'content.manuscript.order', parameters: { catalogueId: book.id, etag } };
  const previous = readHostedCursor(deps, binding, book.id, cursor);
  if (previous && (previous.revisionId !== revisionId || previous.epoch !== epoch))
    throw new InvalidHostedCursorError();
  const issuedAt = previous?.issuedAt ?? deps.clock().getTime();
  const { value, anchor } = await snapshot(deps, book.id, { deadline }, async (client) => {
    const version = await resolveHostedDraftPointSnapshot(client, book.id, revisionId);
    let cursorAfter = previous?.after ?? null;
    if (focus !== undefined) {
      if (routeOf(focus) !== book.route) throw new RevisionPreconditionError();
      const start = await readVersionedHostedPlacement(client, version, focus);
      if (!start) throw new RevisionPreconditionError();
      cursorAfter = start.ordinal === 0 ? null : start.ordinal - 1;
    }
    return pageVersionedHostedPlacements(client, version, {
      mode: 'outline',
      parentId: null,
      occurrenceId: null,
      cursorAfter,
      limit: HOSTED_PAGE_LIMIT,
    });
  });
  if (anchor.epoch !== epoch) throw new RevisionPreconditionError();
  // Repeat one raw slot so each pair is reviewable on one page, even across a boundary.
  const nextCursor =
    value.hasMore && value.lastAfter !== null
      ? writeHostedCursor(deps, binding, {
          revisionId,
          epoch,
          issuedAt,
          after: value.lastAfter - 1,
          origin: value.origin,
        })
      : null;
  return { rows: value.placements, nextCursor };
}

/** Only a server-derived move of the latter chapter before its immediate sibling can reach the planner. */
export async function swapOrder(
  tx: CommandTransaction,
  book: Resource,
  authorId: string,
  expectedRevisionId: string,
  change: OrderSwap,
  write: { transactionId: string; recordedAt: string; revisionId: string },
) {
  const catalogueId = book.id;
  const version = await resolveHostedDraftPointSnapshot(tx, catalogueId, expectedRevisionId);
  const first = await readVersionedHostedPlacement(tx, version, change.firstOccurrenceId);
  const second = await readVersionedHostedPlacement(tx, version, change.secondOccurrenceId);
  if (!first || !second) throw new InvalidHostedStructureError();
  const documents = new Map<string, string>();
  for (const row of [first, second]) {
    const target = chapter(row, catalogueId);
    if (!target) throw new InvalidHostedStructureError();
    documents.set(target.documentId, target.revisionId);
  }
  // The opening is already locked. Serialize with chapter erasure and moderation,
  // then recheck both exact pins (even if the same document occurs twice).
  for (const documentId of [...documents.keys()].sort()) {
    const revisionId = documents.get(documentId)!;
    await lockManuscript(tx, {
      route: book.route,
      authorId,
      catalogueId,
      documentId,
      revisionId,
      expectedRevisionId: revisionId,
      visibility: null,
    });
  }
  const items = await orderItems(tx, catalogueId, authorId, [first, second]);
  if (!items[0]?.canSwapNext) throw new InvalidHostedStructureError();
  const result = await commitHostedVersionDraftMoveInTransaction(createHostedVersionDraftMoveNativeAdapter(), tx, {
    ...write,
    catalogueId,
    input: {
      expectedRevisionId,
      occurrenceId: second.occurrenceId,
      parentId: first.parentId,
      beforeOccurrenceId: first.occurrenceId,
    },
  });
  if (result.value.revisionId !== write.revisionId) throw new RevisionPreconditionError();
  return {
    value: result.value,
    events: [{ type: 'com.rezics.content.manuscript.chapters-reordered.v1', subject: catalogueId, data: result.value }],
  };
}
