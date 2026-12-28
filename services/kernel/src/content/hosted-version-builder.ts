import { HOSTED_DEPTH_LIMIT } from './contract/hosted-chapters-limits.ts';
import { insertVersionedOutlineSequenceNode } from './versioned-outline-sequence.ts';
import {
  HostedVersionBuilderError,
  HOSTED_VERSION_BUILDER_PAGE_MAX,
  type HostedVersionBuilderIndexes,
  type HostedVersionBuilderSequenceApplication,
  type HostedVersionBuilderSequenceItem,
  type HostedVersionBuilderSequenceState,
  type HostedVersionBuilderSiblingRootChange,
} from './hosted-version-builder-model.ts';

export type {
  HostedVersionBuilderAncestor,
  HostedVersionBuilderIndexes,
  HostedVersionBuilderSequenceItem,
  HostedVersionBuilderSequenceState,
} from './hosted-version-builder-model.ts';

async function requireSequenceCount(
  access: HostedVersionBuilderIndexes['siblings'],
  rootId: string | null,
  expected: bigint,
): Promise<void> {
  if (rootId === null) {
    if (expected !== 0n) throw new HostedVersionBuilderError('invalid-tree', 'Hosted version sequence root is missing');
    return;
  }
  const node = await access.readNode(rootId);
  if (node === null || node.treeParentId !== null || node.count !== expected) {
    throw new HostedVersionBuilderError('invalid-tree', 'Hosted version sequence root count does not match its source');
  }
}

/** Apply ordered entries to the native sibling, preorder and chapter sequences. */
export async function applyHostedVersionBuilderSequencePage<Address>(
  state: HostedVersionBuilderSequenceState,
  fromOrdinal: bigint,
  items: readonly HostedVersionBuilderSequenceItem<Address>[],
  indexes: HostedVersionBuilderIndexes,
): Promise<HostedVersionBuilderSequenceApplication<Address>> {
  if (items.length > HOSTED_VERSION_BUILDER_PAGE_MAX) {
    throw new HostedVersionBuilderError('invalid-page', 'Hosted version page exceeds its 20-entry bound');
  }
  const mutableAncestors = state.activeAncestors.map((ancestor) => ({ ...ancestor }));
  const pointFacts: HostedVersionBuilderSequenceApplication<Address>['pointFacts'][number][] = [];
  const siblingRoots = new Map<string | null, HostedVersionBuilderSiblingRootChange>();
  let rootSiblingRootId = state.rootSiblingRootId;
  let rootNextPosition = state.rootNextPosition;
  let preorderRootId = state.preorderRootId;
  let chapterRootId = state.chapterRootId;
  const pageOccurrences = new Set<string>();

  await requireSequenceCount(indexes.siblings, rootSiblingRootId, BigInt(rootNextPosition));
  await requireSequenceCount(indexes.preorder, preorderRootId, fromOrdinal);

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]!;
    const expectedOrdinal = fromOrdinal + BigInt(index);
    if (!Number.isSafeInteger(item.ordinal) || BigInt(item.ordinal) !== expectedOrdinal) {
      throw new HostedVersionBuilderError('invalid-page', 'Hosted version source ordinals are not contiguous');
    }
    if (!Number.isSafeInteger(item.position) || item.position < 0 || !item.occurrenceId) {
      throw new HostedVersionBuilderError('invalid-page', 'Hosted version source placement facts are malformed');
    }
    if (pageOccurrences.has(item.occurrenceId)) {
      throw new HostedVersionBuilderError('invalid-page', 'Hosted version page repeats an occurrence identity');
    }
    pageOccurrences.add(item.occurrenceId);

    let parentAncestorIndex = -1;
    if (item.parentId !== null) {
      parentAncestorIndex = mutableAncestors.findIndex((ancestor) => ancestor.occurrenceId === item.parentId);
      if (parentAncestorIndex < 0) {
        throw new HostedVersionBuilderError(
          'invalid-tree',
          'Hosted version placement parent is outside the active source path',
        );
      }
      mutableAncestors.splice(parentAncestorIndex + 1);
    } else {
      mutableAncestors.length = 0;
    }

    const depth = item.parentId === null ? 1 : mutableAncestors.length + 1;
    if (depth > HOSTED_DEPTH_LIMIT) {
      throw new HostedVersionBuilderError('invalid-tree', 'Hosted version nesting exceeds the hosted depth limit');
    }

    const nextPosition =
      item.parentId === null ? rootNextPosition : mutableAncestors[parentAncestorIndex]!.nextChildPosition;
    if (item.position !== nextPosition) {
      throw new HostedVersionBuilderError('invalid-tree', 'Hosted version sibling positions are not contiguous');
    }

    const siblingRootId =
      item.parentId === null ? rootSiblingRootId : mutableAncestors[parentAncestorIndex]!.childSiblingRootId;
    const siblingsExpectedCount = BigInt(nextPosition);
    await requireSequenceCount(indexes.siblings, siblingRootId, siblingsExpectedCount);
    const siblingRootAfter = await insertVersionedOutlineSequenceNode(
      indexes.siblings,
      siblingRootId,
      siblingsExpectedCount,
      item.occurrenceId,
      item.occurrenceId,
      item.kind === 'chapter' ? 1n : 0n,
    );
    if (item.parentId === null) {
      rootSiblingRootId = siblingRootAfter;
      rootNextPosition += 1;
      siblingRoots.set(null, { parentId: null, rootId: siblingRootAfter, nextPosition: rootNextPosition });
    } else {
      mutableAncestors[parentAncestorIndex] = {
        ...mutableAncestors[parentAncestorIndex]!,
        childSiblingRootId: siblingRootAfter,
        nextChildPosition: nextPosition + 1,
      };
      siblingRoots.set(item.parentId, {
        parentId: item.parentId,
        rootId: siblingRootAfter,
        nextPosition: nextPosition + 1,
      });
    }

    const preorderAfter = await insertVersionedOutlineSequenceNode(
      indexes.preorder,
      preorderRootId,
      expectedOrdinal,
      item.occurrenceId,
      item.occurrenceId,
      item.kind === 'chapter' ? 1n : 0n,
    );
    preorderRootId = preorderAfter;
    if (item.kind === 'chapter') {
      const chapterCount =
        chapterRootId === null ? 0n : ((await indexes.chapters.readNode(chapterRootId))?.count ?? -1n);
      if (chapterCount < 0n) {
        throw new HostedVersionBuilderError('invalid-tree', 'Hosted version chapter root is missing');
      }
      chapterRootId = await insertVersionedOutlineSequenceNode(
        indexes.chapters,
        chapterRootId,
        chapterCount,
        item.occurrenceId,
        item.occurrenceId,
        1n,
      );
    }

    const title = item.availability === 'available' ? item.title : null;
    const target = item.kind === 'chapter' && item.availability === 'available' ? item.target : null;
    pointFacts.push({
      sourceOrdinal: item.ordinal,
      address: item.address,
      occurrenceId: item.occurrenceId,
      parentId: item.parentId,
      position: item.position,
      kind: item.kind,
      title,
      target,
    });

    if (item.kind === 'part') {
      mutableAncestors.push({ occurrenceId: item.occurrenceId, childSiblingRootId: null, nextChildPosition: 0 });
    }
  }

  return {
    state: {
      rootSiblingRootId,
      preorderRootId,
      chapterRootId,
      rootNextPosition,
      activeAncestors: mutableAncestors,
    },
    pointFacts,
    siblingRootChanges: [...siblingRoots.values()],
    logicalWork: {
      siblings: indexes.siblings.work(),
      preorder: indexes.preorder.work(),
      chapters: indexes.chapters.work(),
      pointFactsWritten: pointFacts.length,
      siblingRootsChanged: siblingRoots.size,
    },
  };
}
