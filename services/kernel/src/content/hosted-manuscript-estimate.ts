import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { OrderedHostedPlacement } from './hosted-chapters-model.ts';
import type { HostedPointSelection } from './hosted-publication-point-selection.ts';
import type { HostedPublicationStagedCandidate } from './hosted-publication-staging-model.ts';
import type { HostedVersionSnapshot } from './hosted-version-model.ts';
import activate from './hosted-manuscript-estimate-activate.sql';
import clear from './hosted-manuscript-estimate-clear.sql';
import point from './hosted-manuscript-estimate-point.sql';
import prepare from './hosted-manuscript-estimate-prepare.sql';
import read from './hosted-manuscript-estimate-read.sql';
import replace from './hosted-manuscript-estimate-replace.sql';

function clearManuscriptEstimate(tx: AccessClient, catalogueId: string) {
  return nativeSourceQuery(tx, clear, { route: routeOf(catalogueId)!, catalogue_id: catalogueId });
}

/** A canonical Post has independent disclosure. Alternatives never enter this calculation. */
function canonicalPins(placements: readonly (OrderedHostedPlacement | HostedPublicationStagedCandidate)[]) {
  const documents: string[] = [];
  const revisions: string[] = [];
  for (const placement of placements) {
    if (placement.kind !== 'chapter') continue;
    const target = placement.target;
    if (!target || !('documentId' in target)) return null;
    documents.push(target.documentId);
    revisions.push(target.revisionId);
  }
  return { documents, revisions };
}

export async function replaceManuscriptEstimate(
  tx: AccessClient,
  catalogueId: string,
  generationId: string,
  publicationId: string,
  placements: readonly OrderedHostedPlacement[],
) {
  const pins = canonicalPins(placements);
  if (!pins) return clearManuscriptEstimate(tx, catalogueId);
  await nativeSourceQuery(tx, replace, {
    route: routeOf(catalogueId)!,
    catalogue_id: catalogueId,
    generation_id: generationId,
    publication_id: publicationId,
    ...pins,
  });
}

/** Each fresh page advances the same generation sequence as the tree. Skipping
 * a mixed page permanently breaks estimate coverage for this generation. */
export async function prepareManuscriptEstimate(
  tx: AccessClient,
  snapshot: HostedVersionSnapshot,
  placements: readonly HostedPublicationStagedCandidate[],
) {
  const pins = canonicalPins(placements);
  if (!pins) return;
  await nativeSourceQuery(tx, prepare, {
    route: snapshot.route,
    catalogue_id: snapshot.catalogueId,
    generation_id: snapshot.generationId,
    generation_sequence: snapshot.sequence.toString(),
    ...pins,
  });
}

export function activateManuscriptEstimate(
  tx: AccessClient,
  snapshot: Pick<HostedVersionSnapshot, 'route' | 'catalogueId' | 'generationId' | 'sequence'>,
  chapterCount: string,
  publicationId: string,
) {
  return nativeSourceQuery(tx, activate, {
    route: snapshot.route,
    catalogue_id: snapshot.catalogueId,
    generation_id: snapshot.generationId,
    generation_sequence: snapshot.sequence.toString(),
    chapter_count: chapterCount,
    publication_id: publicationId,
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
