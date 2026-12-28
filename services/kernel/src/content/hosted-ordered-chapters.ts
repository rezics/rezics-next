import type { AccessClient } from '../request/access.ts';
import { HOSTED_PLACEMENT_LIMIT } from './contract/hosted-chapters-limits.ts';
import { InvalidHostedStructureError, type OrderedHostedPlacement } from './hosted-chapters-model.ts';
import {
  readHostedPublicationOrderedSourcePoints,
  resolveHostedPublicationOrderedSource,
} from './hosted-publication-ordered-source.ts';
import { commitHostedDraftPointWrite, type HostedDraftPointRevisionWrite } from './hosted-version-draft-write.ts';

/** Append after the last root sibling using the same ordered insert as a draft edit. */
export async function appendHostedOrderedRootChapter(
  client: AccessClient,
  catalogueId: string,
  expectedRevisionId: string,
  revision: HostedDraftPointRevisionWrite,
  chapter: Extract<OrderedHostedPlacement, { kind: 'chapter' }>,
): Promise<void> {
  await commitHostedDraftPointWrite(client, catalogueId, revision, {
    operation: 'insert',
    expectedRevisionId,
    occurrenceId: chapter.occurrenceId,
    parentId: null,
    beforeOccurrenceId: null,
    title: chapter.title,
    placement: {
      kind: 'chapter',
      target: chapter.target,
      ...(chapter.chapterRole === undefined ? {} : { chapterRole: chapter.chapterRole }),
    },
  });
}

/** Resolve only the explicitly requested members from the canonical ordered draft. */
export async function hostedOrderedReleasePlacements(
  client: AccessClient,
  catalogueId: string,
  revisionId: string,
  occurrenceIds: readonly string[],
): Promise<readonly OrderedHostedPlacement[]> {
  if (!Array.isArray(occurrenceIds) || occurrenceIds.length > HOSTED_PLACEMENT_LIMIT)
    throw new InvalidHostedStructureError();
  const source = await resolveHostedPublicationOrderedSource(client, catalogueId, revisionId);
  if (!occurrenceIds.length) return [];
  const selected = await readHostedPublicationOrderedSourcePoints(client, source, occurrenceIds);
  return selected
    .filter((placement): placement is OrderedHostedPlacement => placement !== null)
    .sort((left, right) => left.ordinal - right.ordinal);
}
