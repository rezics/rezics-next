import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { RevisionPreconditionError } from './command-errors.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import {
  InvalidHostedStructureError,
  type HostedChapterTarget,
  type HostedChapterLanguages,
} from './hosted-chapters-model.ts';
import { validateHostedTarget } from './hosted-target.ts';
import { assertHostedRepin } from './hosted-version-target.ts';
import type { HostedVersionPointValue } from './hosted-version-draft-write.ts';
import {
  HostedVersionHeadChangedError,
  InvalidHostedVersionIdentityError,
  type HostedVersionIndexKind,
  type HostedVersionSnapshot,
} from './hosted-version-model.ts';
import {
  HostedVersionRevisionPointerChangedError,
  commitHostedVersionRevision,
  resolveHostedVersionRevision,
} from './hosted-version-revision.ts';
import {
  commitHostedVersionWrite,
  createHostedVersionWrite,
  hostedVersionSequence,
  readHostedVersionOccurrence,
  readHostedVersionSiblingRoot,
  readHostedVersionSnapshot,
  stageHostedVersionOccurrence,
  type HostedVersionWrite,
} from './hosted-version-store.ts';
import { rankVersionedOutlineSequenceNode } from './versioned-outline-sequence.ts';

export type HostedVersionDraftUpdateWrite = Readonly<{
  revisionId: string;
  expectedRevisionId: string;
  occurrenceId: string;
  title: string;
  target: HostedChapterTarget | null;
  transactionId: string;
  recordedAt: string;
  chapterRole?: import('./hosted-chapters-model.ts').HostedChapterRole | null;
  bodyLanguages?: HostedChapterLanguages;
}>;

function updateError(error: unknown): never {
  if (error instanceof HostedVersionHeadChangedError || error instanceof HostedVersionRevisionPointerChangedError)
    throw new RevisionPreconditionError();
  if (error instanceof InvalidHostedVersionIdentityError)
    throw new InvalidHostedStructureError('Invalid hosted version identity');
  throw error;
}

function nextPointValue(
  current: HostedVersionPointValue,
  title: string,
  target: HostedChapterTarget | null,
): HostedVersionPointValue {
  if (current.kind === 'part') {
    if (target !== null) throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
    return { ...current, title };
  }
  if (current.target === null || target === null)
    throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
  assertHostedRepin(current.target, target);
  return { ...current, title, target };
}

async function replaceIndexValue(
  write: HostedVersionWrite<HostedVersionPointValue>,
  indexKind: HostedVersionIndexKind,
  rootId: string | null,
  occurrenceId: string,
  value: HostedVersionPointValue,
): Promise<void> {
  const access = hostedVersionSequence(write, indexKind);
  const node = await access.readNode(occurrenceId);
  if (node === null) throw new Error('Hosted draft update occurrence is missing from an index');
  if ((await rankVersionedOutlineSequenceNode(access, rootId, occurrenceId)) === null) {
    // Removing a part detaches its preorder range while retaining descendant rows for history.
    if (indexKind === 'preorder') throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
    throw new Error('Hosted draft update occurrence is outside its selected index root');
  }
  access.writeNode({ ...node, value });
}

/** Update one temporal occurrence value and its selected index payloads through one final-per-key overlay. */
export async function commitHostedVersionDraftUpdate(
  client: AccessClient,
  catalogueId: string,
  write: HostedVersionDraftUpdateWrite,
): Promise<HostedVersionSnapshot> {
  try {
    // An older outline may predate the occurrence. Only the current draft can establish an invalid anchor.
    const current = await hostedCatalogue(client, catalogueId);
    if (current?.head_revision_id !== write.expectedRevisionId) throw new RevisionPreconditionError();

    const descriptor = await resolveHostedVersionRevision(client, catalogueId, write.expectedRevisionId);
    if (
      descriptor.kind !== 'ordered' ||
      descriptor.revisionKind !== 'structure' ||
      descriptor.snapshot.generationKind !== 'draft'
    ) {
      throw new RevisionPreconditionError();
    }

    const snapshot = await readHostedVersionSnapshot(
      client,
      catalogueId,
      descriptor.snapshot.generationId,
      descriptor.snapshot.sequence,
    );
    if (!snapshot) throw new Error('Hosted draft update snapshot is missing');
    if (
      snapshot.route !== descriptor.snapshot.route ||
      snapshot.catalogueId !== descriptor.snapshot.catalogueId ||
      snapshot.generationId !== descriptor.snapshot.generationId ||
      snapshot.generationKind !== 'draft' ||
      snapshot.sequence !== descriptor.snapshot.sequence
    ) {
      throw new InvalidHostedVersionIdentityError();
    }

    const route = routeOf(catalogueId);
    if (route === null || routeOf(write.occurrenceId) !== route) {
      throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
    }
    const occurrence = await readHostedVersionOccurrence<HostedVersionPointValue>(client, snapshot, write.occurrenceId);
    if (!occurrence) throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
    if (write.target !== null) validateHostedTarget(write.target, catalogueId);
    const value = {
      ...nextPointValue(occurrence.value, write.title, write.target),
      ...(write.bodyLanguages === undefined ? {} : { bodyLanguages: write.bodyLanguages }),
    };

    if (write.chapterRole !== undefined) {
      if (value.kind !== 'chapter') throw new InvalidHostedStructureError('Only chapters can have a story role');
      if (write.chapterRole === null) delete value.chapterRole;
      else value.chapterRole = write.chapterRole;
    }
    const storeWrite = createHostedVersionWrite<HostedVersionPointValue>(client, snapshot);
    await replaceIndexValue(storeWrite, 'preorder', snapshot.preorderRootId, write.occurrenceId, value);
    const siblingRoot = await readHostedVersionSiblingRoot(client, snapshot, occurrence.parentOccurrenceId);
    await replaceIndexValue(storeWrite, 'sibling', siblingRoot?.rootNodeId ?? null, write.occurrenceId, value);
    if (occurrence.value.kind === 'chapter') {
      await replaceIndexValue(storeWrite, 'chapter', snapshot.chapterRootId, write.occurrenceId, value);
    }

    stageHostedVersionOccurrence(storeWrite, write.occurrenceId, {
      parentOccurrenceId: occurrence.parentOccurrenceId,
      subtreeSize: occurrence.subtreeSize,
      value,
    });
    const committed = await commitHostedVersionWrite(client, storeWrite);
    await commitHostedVersionRevision(client, {
      revisionKind: 'structure',
      revisionId: write.revisionId,
      snapshot: {
        route: committed.route,
        catalogueId: committed.catalogueId,
        generationId: committed.generationId,
        generationKind: 'draft',
        sequence: committed.sequence,
      },
      expectedDraftRevisionId: write.expectedRevisionId,
      recordedTransactionId: write.transactionId,
      recordedAt: write.recordedAt,
    });
    return committed;
  } catch (error) {
    updateError(error);
  }
}
