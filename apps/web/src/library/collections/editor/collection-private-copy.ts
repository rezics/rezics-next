import {
  collectionTargetIdentity,
  isCollectionTarget,
  sameResource,
  type CollectionTarget,
  type PresentedReadingDestination,
} from '@rezics/operations/resource';
export const COLLECTION_PRIVATE_COPY_LIMIT = 10;
export const COLLECTION_PRIVATE_COPY_REVISION_MAX = 2_147_483_647;
export const collectionCopyId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const collectionCopyDigest = /^[0-9a-f]{64}$/;

type CopyOccurrence = Readonly<{ id: string; target: CollectionTarget; destination?: PresentedReadingDestination }>;
export type CollectionCopySelection = Readonly<{
  sourceCollectionId: string;
  sourceRevision: number;
  members: readonly CopyOccurrence[];
}>;
export type CollectionCopyPreview = Readonly<{
  source: Readonly<{ id: string; revision: number; title: string }>;
  members: readonly CopyOccurrence[];
  previewSha256: string;
}>;

/** Capture in native window order. Distinct occurrences can reference the same resource. */
export function captureCollectionCopySelection(
  sourceCollectionId: string,
  sourceRevision: number,
  rows: readonly CopyOccurrence[],
  selected: ReadonlySet<string>,
): CollectionCopySelection | null {
  if (
    !collectionCopyId.test(sourceCollectionId) ||
    !Number.isSafeInteger(sourceRevision) ||
    sourceRevision < 1 ||
    sourceRevision > COLLECTION_PRIVATE_COPY_REVISION_MAX ||
    selected.size < 1 ||
    selected.size > COLLECTION_PRIVATE_COPY_LIMIT
  )
    return null;

  const members = rows.filter(({ id }) => selected.has(id));
  if (
    members.length !== selected.size ||
    new Set(members.map(({ id }) => id)).size !== selected.size ||
    members.some(({ id, target }) => !collectionCopyId.test(id) || !isCollectionTarget(target))
  )
    return null;

  return Object.freeze({
    sourceCollectionId,
    sourceRevision,
    members: Object.freeze(
      members.map(({ id, target, destination }) =>
        Object.freeze({
          id,
          ...(destination ? { destination } : {}),
          target: Object.freeze(collectionTargetIdentity(target)),
        }),
      ),
    ),
  });
}

export function copyPlacement(value?: PresentedReadingDestination) {
  if (value?.state !== 'available') return value?.state;
  return JSON.stringify([
    value.context,
    value.holderId,
    value.statement,
    value.position,
    value.series?.id,
    value.series?.statement,
    value.origin?.id,
    value.origin?.statement,
    value.originUnavailable,
    value.language,
    value.languageStatement,
  ]);
}

export function collectionCopyPreviewMatches(selection: CollectionCopySelection, preview: CollectionCopyPreview) {
  return (
    preview.source.id === selection.sourceCollectionId &&
    preview.source.revision === selection.sourceRevision &&
    collectionCopyDigest.test(preview.previewSha256) &&
    preview.members.length === selection.members.length &&
    preview.members.every(
      (member, index) =>
        member.id === selection.members[index]?.id &&
        copyPlacement(member.destination) === copyPlacement(selection.members[index]?.destination) &&
        sameResource(member.target, selection.members[index]!.target),
    )
  );
}

export function captureCollectionCopyCommand(
  selection: CollectionCopySelection,
  previewSha256: string,
  title: string,
  viewer: string,
  csrfToken: string,
  credential: string,
  idempotencyKey: string = crypto.randomUUID(),
  drafts?: ReadonlyMap<string, { target: CollectionTarget; note: string }>,
) {
  const notes = selection.members.flatMap(({ id, target }) => {
    const draft = drafts?.get(id);
    if (drafts && (!draft || !sameResource(target, draft.target))) throw new Error('Selection changed');
    return draft?.note ? [Object.freeze({ memberId: id, note: draft.note })] : [];
  });
  return Object.freeze({
    data: Object.freeze({
      viewer,
      credential,
      idempotencyKey,
      title,
      sourceCollectionId: selection.sourceCollectionId,
      sourceRevision: selection.sourceRevision,
      ...(notes.length ? { notes: Object.freeze(notes) } : {}),
      memberIds: Object.freeze(selection.members.map(({ id }) => id)),
      previewSha256,
    }),
    headers: Object.freeze({ 'X-CSRF-Token': csrfToken }),
  });
}

export type CollectionCopyCommand = ReturnType<typeof captureCollectionCopyCommand>;
export type CollectionCopyFailure = { state: 'changed' | 'forbidden' | 'invalid' | 'unavailable' };
export type CollectionCopyResult = { state: 'created'; id: string } | CollectionCopyFailure;
