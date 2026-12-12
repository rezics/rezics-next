import type { AccessClient } from '../request/access.ts';
import { collectHostedPartPath } from './hosted-part-path.ts';
import { ContentNotFoundError } from './reads.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type OrderedHostedPlacement,
} from './hosted-chapters-model.ts';
import { HostedVersionReadAnchorError, type HostedVersionReadIndex } from './hosted-version-read-pages-model.ts';
import {
  readHostedVersionChapterPage,
  readHostedVersionChildrenPage,
  readHostedVersionOutlinePage,
} from './hosted-version-read-pages.ts';
import {
  createHostedVersionSequenceReadAccess,
  createHostedVersionWrite,
  hostedVersionSequence,
  readHostedVersionOccurrence,
  readHostedVersionSiblingRoot,
  readHostedVersionOccurrences,
  readHostedVersionSiblingRoots,
  type HostedVersionWrite,
} from './hosted-version-store.ts';
import type { HostedVersionPointValue } from './hosted-version-draft-write.ts';
import type { HostedVersionOccurrenceValue, HostedVersionSnapshot } from './hosted-version-model.ts';
import {
  chapterRankVersionedOutlineSequenceNode,
  rankVersionedOutlineSequenceNode,
  rankVersionedOutlineSequenceNodes,
  selectVersionedOutlineSequenceNode,
} from './versioned-outline-sequence.ts';

export type HostedVersionedPageQuery = Readonly<{
  mode: 'children' | 'previous' | 'next' | 'outline';
  parentId: string | null;
  occurrenceId: string | null;
  cursorAfter: number | null;
  limit: number;
}>;

export type HostedVersionedPage = Readonly<{
  placements: readonly OrderedHostedPlacement[];
  origin: number;
  lastAfter: number | null;
  hasMore: boolean;
}>;

function asPlacement(
  occurrenceId: string,
  parentId: string | null,
  position: number,
  ordinal: number,
  value: HostedVersionPointValue,
): OrderedHostedPlacement {
  if (value.kind === 'chapter') {
    if (!value.target) throw new Error('Hosted version chapter is missing its exact target');
    return {
      occurrenceId,
      parentId,
      position,
      ordinal,
      title: value.title,
      kind: 'chapter',
      target: value.target,
      ...(value.chapterRole === undefined ? {} : { chapterRole: value.chapterRole }),
      ...(value.bodyLanguages === undefined ? {} : { bodyLanguages: value.bodyLanguages }),
    };
  }
  return { occurrenceId, parentId, position, ordinal, title: value.title, kind: 'part' };
}

function wireRank(rank: bigint): number {
  if (rank < 0n || rank > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError('Hosted version rank exceeds the exact numeric wire range');
  return Number(rank);
}

function indexes(client: AccessClient, snapshot: HostedVersionSnapshot) {
  const write = createHostedVersionWrite<HostedVersionPointValue>(client, snapshot);
  return {
    write,
    sibling(rootId: string | null): HostedVersionReadIndex<HostedVersionPointValue> {
      return { rootId, access: hostedVersionSequence(write, 'sibling') };
    },
    preorder(): HostedVersionReadIndex<HostedVersionPointValue> {
      return { rootId: snapshot.preorderRootId, access: hostedVersionSequence(write, 'preorder') };
    },
    chapter(): HostedVersionReadIndex<HostedVersionPointValue> {
      return { rootId: snapshot.chapterRootId, access: hostedVersionSequence(write, 'chapter') };
    },
  };
}

function pageIndexes(client: AccessClient, snapshot: HostedVersionSnapshot) {
  return {
    sibling: createHostedVersionSequenceReadAccess<HostedVersionPointValue>(client, snapshot, 'sibling'),
    preorder: createHostedVersionSequenceReadAccess<HostedVersionPointValue>(client, snapshot, 'preorder'),
    chapter: createHostedVersionSequenceReadAccess<HostedVersionPointValue>(client, snapshot, 'chapter'),
  };
}

function siblingPageIndex(
  access: ReturnType<typeof pageIndexes>['sibling'],
  rootId: string | null,
): HostedVersionReadIndex<HostedVersionPointValue> {
  return { rootId, access };
}

async function continuationNode(
  index: HostedVersionReadIndex<HostedVersionPointValue>,
  after: number,
): Promise<string> {
  const selected = await selectVersionedOutlineSequenceNode(index.access, index.rootId, BigInt(after));
  if (!selected) throw new InvalidHostedCursorError();
  return selected.id;
}

async function siblingPosition(
  write: HostedVersionWrite<HostedVersionPointValue>,
  siblingRootId: string | null,
  occurrenceId: string,
): Promise<number> {
  const rank = await rankVersionedOutlineSequenceNode(
    hostedVersionSequence(write, 'sibling'),
    siblingRootId,
    occurrenceId,
  );
  if (rank === null) throw new Error('Hosted version occurrence is missing from its sibling index');
  return wireRank(rank);
}

type HostedPlacementCandidate = Readonly<{ nodeId: string }>;
type HydratedHostedCandidate<Candidate extends HostedPlacementCandidate> = Readonly<{
  candidate: Candidate;
  occurrence: HostedVersionOccurrenceValue<HostedVersionPointValue>;
  siblingRootId: string | null;
}>;

async function readCandidateOccurrences<Candidate extends HostedPlacementCandidate>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  candidates: readonly Candidate[],
  missingMessage: string,
) {
  const occurrences = await readHostedVersionOccurrences<HostedVersionPointValue>(
    client,
    snapshot,
    candidates.map((candidate) => candidate.nodeId),
  );
  return candidates.map((candidate) => {
    const occurrence = occurrences.get(candidate.nodeId);
    if (!occurrence) throw new Error(missingMessage);
    return { candidate, occurrence };
  });
}

async function hydrateCandidates<Candidate extends HostedPlacementCandidate>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  candidates: readonly Candidate[],
  missingMessage: string,
): Promise<readonly HydratedHostedCandidate<Candidate>[]> {
  const selected = await readCandidateOccurrences(client, snapshot, candidates, missingMessage);
  const roots = await readHostedVersionSiblingRoots(
    client,
    snapshot,
    selected.map(({ occurrence }) => occurrence.parentOccurrenceId),
  );
  return selected.map(({ candidate, occurrence }) => ({
    candidate,
    occurrence,
    siblingRootId: roots.get(occurrence.parentOccurrenceId)?.rootNodeId ?? null,
  }));
}

/** Resolve one live tree member at the mapped snapshot; removed subtrees are absent from the indexes. */
export async function readVersionedHostedPlacement(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  occurrenceId: string,
): Promise<OrderedHostedPlacement | null> {
  const occurrence = await readHostedVersionOccurrence<HostedVersionPointValue>(client, snapshot, occurrenceId);
  if (!occurrence) return null;
  const access = indexes(client, snapshot);
  const preorderRank = await rankVersionedOutlineSequenceNode(
    access.preorder().access,
    snapshot.preorderRootId,
    occurrenceId,
  );
  if (preorderRank === null) return null;
  const siblingRoot = await readHostedVersionSiblingRoot(client, snapshot, occurrence.parentOccurrenceId);
  const position = await siblingPosition(access.write, siblingRoot?.rootNodeId ?? null, occurrenceId);
  return asPlacement(occurrenceId, occurrence.parentOccurrenceId, position, wireRank(preorderRank), occurrence.value);
}

/** Keep a detached or malformed starting point from authorizing a parent walk.
 * Follow only the selected product edges. The collected values are provisional
 * until both exact index memberships have closed for every remaining Part. */
export async function readVersionedHostedPartPath(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  firstPartId: string,
  checkRoute: (id: string) => void,
) {
  const ancestors: HostedVersionOccurrenceValue<HostedVersionPointValue>[] = [];
  const path = await collectHostedPartPath(firstPartId, async (id) => {
    checkRoute(id);
    if (id === firstPartId) return readVersionedHostedPlacement(client, snapshot, id);
    const occurrence = await readHostedVersionOccurrence<HostedVersionPointValue>(client, snapshot, id);
    if (!occurrence) return null;
    if (occurrence.occurrenceId !== id) throw new Error('Invalid hosted ancestor identity');
    ancestors.push(occurrence);
    return {
      occurrenceId: id,
      parentId: occurrence.parentOccurrenceId,
      kind: occurrence.value.kind,
      title: occurrence.value.title,
    };
  });
  if (!ancestors.length) return path;

  // These are the same ranks as readVersionedHostedPlacement, partitioned
  // by index and ordered leaf to root. A deleted subtree can retain point rows.
  const access = pageIndexes(client, snapshot);
  const preorder = await rankVersionedOutlineSequenceNodes(
    access.preorder,
    ancestors.map(({ occurrenceId }) => ({ rootId: snapshot.preorderRootId, nodeId: occurrenceId })),
  );
  if (preorder.length !== ancestors.length || preorder.some((rank) => rank === null))
    return { state: 'not-found' as const };
  const roots = await readHostedVersionSiblingRoots(
    client,
    snapshot,
    ancestors.map(({ parentOccurrenceId }) => parentOccurrenceId),
  );
  const positions = await rankVersionedOutlineSequenceNodes(
    access.sibling,
    ancestors.map(({ occurrenceId, parentOccurrenceId }) => ({
      rootId: roots.get(parentOccurrenceId)?.rootNodeId ?? null,
      nodeId: occurrenceId,
    })),
  );
  for (const [index, occurrence] of ancestors.entries()) {
    const position = positions[index];
    if (position === null || position === undefined)
      throw new Error('Hosted version occurrence is missing from its sibling index');
    wireRank(position);
    wireRank(preorder[index]!);
    if (occurrence.value.kind === 'chapter' && !occurrence.value.target)
      throw new Error('Hosted version chapter is missing its exact target');
  }
  return path;
}

async function pageChildren(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  query: HostedVersionedPageQuery,
): Promise<HostedVersionedPage> {
  const access = pageIndexes(client, snapshot);
  if (query.parentId !== null) {
    const parent = await readHostedVersionOccurrence<HostedVersionPointValue>(client, snapshot, query.parentId);
    if (!parent || parent.value.kind !== 'part') throw new ContentNotFoundError();
    if ((await rankVersionedOutlineSequenceNode(access.preorder, snapshot.preorderRootId, query.parentId)) === null)
      throw new ContentNotFoundError();
  }
  const siblingRoot = await readHostedVersionSiblingRoot(client, snapshot, query.parentId);
  const siblings = siblingPageIndex(access.sibling, siblingRoot?.rootNodeId ?? null);
  const afterNodeId = query.cursorAfter === null ? undefined : await continuationNode(siblings, query.cursorAfter);
  const page = await readHostedVersionChildrenPage(siblings, {
    limit: query.limit,
    ...(afterNodeId === undefined ? {} : { afterNodeId }),
  });
  const window = page.candidates.slice(0, query.limit);
  // Point replacement changes the occurrence without rewriting sibling nodes.
  // Use the sibling index for order and the selected snapshot for the chapter pin and languages.
  const selected = await readCandidateOccurrences(
    client,
    snapshot,
    window,
    'Hosted version sibling is missing occurrence state',
  );
  const placements = selected.map(({ candidate, occurrence }) => {
    if (occurrence.parentOccurrenceId !== query.parentId)
      throw new Error('Hosted version sibling belongs to a different parent');
    return asPlacement(candidate.nodeId, query.parentId, candidate.position, candidate.position, occurrence.value);
  });
  return {
    placements,
    origin: -1,
    lastAfter: window.at(-1)?.position ?? null,
    hasMore: page.hasMore,
  };
}

async function pageOutline(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  query: HostedVersionedPageQuery,
): Promise<HostedVersionedPage> {
  const access = pageIndexes(client, snapshot);
  const preorder = siblingPageIndex(access.preorder, snapshot.preorderRootId);
  const afterNodeId = query.cursorAfter === null ? undefined : await continuationNode(preorder, query.cursorAfter);
  const page = await readHostedVersionOutlinePage(preorder, {
    limit: query.limit,
    ...(afterNodeId === undefined ? {} : { afterNodeId }),
  });
  const window = page.candidates.slice(0, query.limit);
  const hydrated = await hydrateCandidates(
    client,
    snapshot,
    window,
    'Hosted version outline member is missing occurrence state',
  );
  const positions = await rankVersionedOutlineSequenceNodes(
    access.sibling,
    hydrated.map(({ candidate, siblingRootId }) => ({ rootId: siblingRootId, nodeId: candidate.nodeId })),
  );
  const placements = hydrated.map(({ candidate, occurrence }, index) => {
    const position = positions[index];
    if (position === null || position === undefined)
      throw new Error('Hosted version occurrence is missing from its sibling index');
    return asPlacement(
      candidate.nodeId,
      occurrence.parentOccurrenceId,
      wireRank(position),
      candidate.ordinal,
      occurrence.value,
    );
  });
  return {
    placements,
    origin: -1,
    lastAfter: window.at(-1)?.ordinal ?? null,
    hasMore: page.hasMore,
  };
}

async function pageChapters(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  query: HostedVersionedPageQuery,
): Promise<HostedVersionedPage> {
  if (query.occurrenceId === null) throw new InvalidHostedStructureError();
  const access = pageIndexes(client, snapshot);
  const preorder = siblingPageIndex(access.preorder, snapshot.preorderRootId);
  const chapters = siblingPageIndex(access.chapter, snapshot.chapterRootId);
  const originRank = await chapterRankVersionedOutlineSequenceNode(
    preorder.access,
    preorder.rootId,
    query.occurrenceId,
  );
  if (originRank === null) throw new ContentNotFoundError();
  const originNode = await preorder.access.readNode(query.occurrenceId);
  if (!originNode) throw new ContentNotFoundError();
  const originWeight = originNode.chapterWeight ?? 0n;
  const firstRank = query.mode === 'next' ? originRank + originWeight : originRank - 1n;
  const origin = query.mode === 'next' ? wireRank(firstRank) - 1 : wireRank(originRank);
  const afterNodeId = query.cursorAfter === null ? undefined : await continuationNode(chapters, query.cursorAfter);
  const page = await readHostedVersionChapterPage(preorder, chapters, {
    originNodeId: query.occurrenceId,
    direction: query.mode === 'previous' ? 'previous' : 'next',
    limit: query.limit,
    ...(afterNodeId === undefined ? {} : { afterNodeId }),
  });
  const window = page.candidates.slice(0, query.limit);
  const hydrated = await hydrateCandidates(
    client,
    snapshot,
    window,
    'Hosted version chapter member is missing occurrence state',
  );
  const positions = await rankVersionedOutlineSequenceNodes(
    access.sibling,
    hydrated.map(({ candidate, siblingRootId }) => ({ rootId: siblingRootId, nodeId: candidate.nodeId })),
  );
  const placements = hydrated.map(({ candidate, occurrence }, index) => {
    const position = positions[index];
    if (position === null || position === undefined)
      throw new Error('Hosted version occurrence is missing from its sibling index');
    return asPlacement(
      candidate.nodeId,
      occurrence.parentOccurrenceId,
      wireRank(position),
      wireRank(candidate.rank),
      occurrence.value,
    );
  });
  return {
    placements,
    origin,
    lastAfter: window.at(-1) ? wireRank(window.at(-1)!.rank) : null,
    hasMore: page.hasMore,
  };
}

/** Page children, outline or chapter navigation from the mapped draft snapshot. */
export async function pageVersionedHostedPlacements(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  query: HostedVersionedPageQuery,
): Promise<HostedVersionedPage> {
  try {
    if (query.mode === 'children') return await pageChildren(client, snapshot, query);
    if (query.mode === 'outline') return await pageOutline(client, snapshot, query);
    return await pageChapters(client, snapshot, query);
  } catch (error) {
    if (error instanceof HostedVersionReadAnchorError)
      throw query.cursorAfter === null ? new ContentNotFoundError() : new InvalidHostedCursorError();
    throw error;
  }
}
