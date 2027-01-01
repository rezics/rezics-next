import type { AccessClient } from '../request/access.ts';
import { ContentNotFoundError } from './read-errors.ts';
import { HOSTED_DEPTH_LIMIT, HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type OrderedHostedPlacement,
  type HostedChapterWindowInput,
} from './hosted-chapters-model.ts';
import { HostedVersionReadAnchorError, type HostedVersionReadIndex } from './hosted-version-read-pages-model.ts';
import {
  readHostedSequenceRanks,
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
  around?: string;
  last?: true;
  limit: number;
}>;

export type HostedVersionedPage = Readonly<{
  placements: readonly OrderedHostedPlacement[];
  origin: number;
  originChapter?: number;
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
  let after = query.cursorAfter;
  if (query.around !== undefined) {
    // The sibling tree is ranked at this revision. Seeking never walks preceding chapters.
    const rank = await rankVersionedOutlineSequenceNode(access.sibling, siblings.rootId, query.around);
    if (rank === null) throw new ContentNotFoundError();
    const start = Math.floor(wireRank(rank) / query.limit) * query.limit;
    after = start === 0 ? null : start - 1;
  }
  const afterNodeId = after === null ? undefined : await continuationNode(siblings, after);
  const page = await readHostedVersionChildrenPage(siblings, {
    limit: query.limit,
    ...(query.last ? { last: true } : {}),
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

async function chapterPlacements(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  access: ReturnType<typeof pageIndexes>,
  window: readonly { nodeId: string; rank: bigint }[],
) {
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
  return hydrated.map(({ candidate, occurrence }, index) => {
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
}

/** Resolve product parents in breadth-first batches on the same revision. Empty Parts
 * never occupy a chapter number. Point edits live on occurrences, not the index nodes. */
async function chapterPaths(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  chapters: readonly OrderedHostedPlacement[],
) {
  const parts = new Map<string, { title: string; parent: string | null }>();
  let frontier = new Set(chapters.flatMap((item) => (item.parentId ? [item.parentId] : [])));
  for (let depth = 0; frontier.size; depth++) {
    if (depth >= HOSTED_DEPTH_LIMIT) throw new InvalidHostedStructureError();
    const batch = await readHostedVersionOccurrences<HostedVersionPointValue>(client, snapshot, [...frontier]);
    for (const id of frontier) {
      const row = batch.get(id);
      if (!row || row.value.kind !== 'part') throw new InvalidHostedStructureError();
      parts.set(id, { title: row.value.title, parent: row.parentOccurrenceId });
    }
    frontier = new Set([...batch.values()].flatMap(({ parentOccurrenceId: id }) => (id && !parts.has(id) ? [id] : [])));
  }
  return chapters.map(({ parentId }) => {
    const path: string[] = [];
    while (parentId !== null) {
      const part = parts.get(parentId);
      if (!part || path.length >= HOSTED_DEPTH_LIMIT) throw new InvalidHostedStructureError();
      path.push(part.title);
      parentId = part.parent;
    }
    return path.reverse();
  });
}

export async function readChapterWindow(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  input: HostedChapterWindowInput,
) {
  const chapterCount = wireRank(snapshot.chapterCount);
  const access = pageIndexes(client, snapshot);
  const chapters = siblingPageIndex(access.chapter, snapshot.chapterRootId);
  const width = input.search ? HOSTED_PAGE_LIMIT * 4 : HOSTED_PAGE_LIMIT;
  let anchor: number | undefined;
  if (input.around !== undefined) {
    const rank = await rankVersionedOutlineSequenceNode(chapters.access, chapters.rootId, input.around);
    if (rank === null) throw new ContentNotFoundError();
    anchor = wireRank(rank) + 1;
  }
  const point = anchor ?? input.fromChapter ?? input.throughChapter;
  if (point !== undefined && point > chapterCount) throw new ContentNotFoundError();
  if (!chapterCount) return { chapterCount, firstChapter: 0, lastChapter: 0, matches: [] };
  const firstChapter =
    anchor !== undefined
      ? Math.max(1, Math.min(anchor - Math.floor(width / 2), chapterCount - width + 1))
      : input.throughChapter !== undefined
        ? Math.max(1, input.throughChapter - width + 1)
        : (input.fromChapter ?? 1);
  const lastChapter = input.throughChapter ?? Math.min(chapterCount, firstChapter + width - 1);
  const candidates = await readHostedSequenceRanks(
    chapters,
    BigInt(firstChapter - 1),
    lastChapter - firstChapter + 1,
    snapshot.chapterCount,
  );
  if (anchor !== undefined && candidates[anchor - firstChapter]?.nodeId !== input.around)
    throw new ContentNotFoundError();
  const placements = await chapterPlacements(client, snapshot, access, candidates);
  const paths = await chapterPaths(client, snapshot, placements);
  const query = input.search?.normalize('NFKC').toLowerCase();
  const matches = placements.flatMap((placement, i) => {
    if (placement.kind !== 'chapter') throw new InvalidHostedStructureError();
    const parts = paths[i]!;
    if (query && ![...parts, placement.title].join(' / ').normalize('NFKC').toLowerCase().includes(query)) return [];
    return [{ placement, parts, number: firstChapter + i }];
  });
  return { chapterCount, firstChapter, lastChapter, matches };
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
  const placements = await chapterPlacements(client, snapshot, access, window);
  return {
    placements,
    origin,
    ...(query.mode === 'previous' && originWeight === 1n ? { originChapter: origin + 1 } : {}),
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
