import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { OrderedHostedPlacement } from './hosted-chapters-model.ts';
import type { HostedPointSelection } from './hosted-publication-point-selection.ts';
import clear from './hosted-manuscript-estimate-clear.sql';
import point from './hosted-manuscript-estimate-point.sql';
import read from './hosted-manuscript-estimate-read.sql';
import replace from './hosted-manuscript-estimate-replace.sql';

export function clearManuscriptEstimate(tx: AccessClient, catalogueId: string) {
  return nativeSourceQuery(tx, clear, { route: routeOf(catalogueId)!, catalogue_id: catalogueId });
}

/** Consume only the canonical selection admitted by the public release command.
 * A mixed Book has independent Post disclosure that this local aggregate cannot track. */
export async function replaceManuscriptEstimate(
  tx: AccessClient,
  catalogueId: string,
  publicationId: string,
  placements: readonly OrderedHostedPlacement[],
) {
  const documents: string[] = [];
  const revisions: string[] = [];
  for (const placement of placements) {
    if (placement.kind !== 'chapter') continue;
    const target = placement.target;
    if (!('documentId' in target)) return clearManuscriptEstimate(tx, catalogueId);
    documents.push(target.documentId);
    revisions.push(target.revisionId);
  }
  await nativeSourceQuery(tx, replace, {
    route: routeOf(catalogueId)!,
    catalogue_id: catalogueId,
    publication_id: publicationId,
    documents,
    revisions,
  });
}

/** Point correction preserves document identity. A translation-only change
 * advances the publication without adding a second canonical contribution. */
export async function advanceManuscriptEstimate(
  tx: AccessClient,
  catalogueId: string,
  publicationId: string,
  selection: HostedPointSelection,
) {
  const next = selection.kind === 'publishChapter' ? selection.chapter : selection.draftChapter;
  const previous = selection.kind === 'replacePublishedChapter' ? selection.publicChapter : null;
  if (next.kind !== 'chapter' || !('documentId' in next.target)) return clearManuscriptEstimate(tx, catalogueId);
  await nativeSourceQuery(tx, point, {
    route: routeOf(catalogueId)!,
    catalogue_id: catalogueId,
    previous_publication_id: selection.expectedPublicationId,
    publication_id: publicationId,
    document_id: next.target.documentId,
    previous_revision_id: previous?.target?.revisionId ?? null,
    revision_id: next.target.revisionId,
  });
}

export async function readManuscriptEstimate(client: AccessClient, catalogueId: string, publicationId: string) {
  const row = await nativeSourceQuery(client, read, {
    route: routeOf(catalogueId)!,
    catalogue_id: catalogueId,
    publication_id: publicationId,
  });
  if (!row?.chapter_count) return;
  const chapterCount = Number(row.chapter_count);
  if (!Number.isSafeInteger(chapterCount)) return;
  const characterCount = row.character_count === null ? undefined : Number(row.character_count);
  const wordCount = row.word_count === null ? undefined : Number(row.word_count);
  return {
    chapterCount,
    ...(characterCount !== undefined && Number.isSafeInteger(characterCount) && { characterCount }),
    ...(wordCount !== undefined && Number.isSafeInteger(wordCount) && { wordCount }),
  };
}
