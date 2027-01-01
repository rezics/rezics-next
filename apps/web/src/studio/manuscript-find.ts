import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { findSnapshotPassages, type EditorPassage } from '@rezics/editor';
import type { ProjectMarker } from '../features/catalogue/cite/project-review';
import { readWithin } from '../kernel/read-deadline';
import type { StudioResult } from './contract';
import { sameHostedTarget } from './hosted-contract';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptItem } from './manuscript-contract';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { referenceSearchBody } from './manuscript-reference-passage';

type Address = {
  cursor: string | null;
  remaining: readonly ManuscriptItem[];
  start: number;
  checked: number;
};

export type DraftHit = { item: ManuscriptItem; passage: EditorPassage };
export const draftGroupSize = 12;
export type DraftResults = {
  review?: {
    kept: number;
    inChapter: number;
    through: number;
    more?: number;
    restarted?: boolean;
  };
  query: string;
  hits: DraftHit[];
  position: number;
  previous: Address[];
  origin: Address;
  next: Address | null;
  checked: number;
  issue?: 'changed' | 'unavailable' | undefined;
};
export type DraftReturn = {
  query: string;
  citation?: ProjectMarker | undefined;
  pending?: DraftResults;
  selection?: { hit: DraftHit; results: DraftResults };
};

export function draftPage(
  query: string,
  previous: Address[] = [],
  origin: Address = {
    cursor: null,
    remaining: [],
    start: 0,
    checked: 0,
  },
  position = 1,
): DraftResults {
  return { query, position, previous, origin, next: origin, checked: origin.checked, hits: [] };
}

/** A result group can start inside a chapter. Only reuse saved native addresses, never seek by offsets. */
export function draftResultPage(page: DraftResults, position: number) {
  if (position === 1) return draftPage(page.query);
  if (position === page.position + 1 && page.next && page.hits.length && !page.issue)
    return draftPage(page.query, [...page.previous, page.origin].slice(-8), page.next, position);
  const index = page.previous.length - (page.position - position);
  const address = page.previous[index];
  if (address) return draftPage(page.query, page.previous.slice(0, index), address, position);
}

class SearchStopped extends Error {
  constructor(readonly issue: 'changed' | 'unavailable' | 'denied') {
    super(issue);
  }
}

/** Keep the first unread address on interruption, even inside a single long draft. */
export async function findDraftText(
  page: DraftResults,
  catalogueId: string,
  { viewer: expectedViewer, locale }: Pick<ManuscriptBinding, 'viewer' | 'locale'>,
  signal: AbortSignal,
  current: () => boolean,
  denied: () => void,
  update: (results: DraftResults) => void,
  reference?: { writingId: string | undefined },
) {
  const address = { catalogueId, expectedViewer, locale };
  const active = () => !signal.aborted && current();
  async function read<T>(request: (signal: AbortSignal) => Promise<StudioResult<T>>) {
    const result = await readWithin(request, signal, 20_000);
    if (!active()) throw new SearchStopped('denied');
    if (result.ok) return result.value;
    const { kind } = result.error;
    if (kind === 'denied' || kind === 'withdrawn') throw new SearchStopped('denied');
    throw new SearchStopped(kind === 'stale' || kind === 'invalid' ? 'changed' : 'unavailable');
  }

  const limit = draftGroupSize;
  // First fill one result group. Continue beyond the first two header pages only to reach a match.
  const batchReads = 42;
  const seen = new Set<string | null>();
  let reads = 0;
  let { next, checked, hits } = page;
  const progress = (): DraftResults => ({
    query: page.query,
    position: page.position,
    ...(page.review && { review: page.review }),
    origin: page.origin,
    previous: page.previous,
    next,
    checked,
    hits,
  });
  try {
    while (active() && next && reads < batchReads * 3 && hits.length < limit) {
      if (reads && reads % batchReads === 0 && hits.length) break;
      await nextVisibleRead(signal, reads && reads % batchReads === 0 ? 150 : 0);
      if (!active()) return;
      reads++;
      const { cursor, remaining, start }: Address = next;
      const item = remaining[0];
      if (!item) {
        const { items, nextCursor } = await read((signal) =>
          manuscriptNative.listDocuments({ ...address, cursor }, signal),
        );
        if (items.some((row) => row.catalogueId !== catalogueId || row.documentId === catalogueId)) return denied();
        seen.add(cursor);
        if (nextCursor && seen.has(nextCursor)) throw new SearchStopped('changed');
        const candidates = items.filter((row) => row.documentId !== reference?.writingId);
        next =
          candidates.length || nextCursor ? { cursor: nextCursor, remaining: candidates, start: 0, checked } : null;
      } else {
        const view = await read((signal) =>
          manuscriptNative.readDocument({ ...address, documentId: item.documentId }, signal),
        );
        if (
          view.authorId !== expectedViewer.accountId ||
          view.catalogueId !== catalogueId ||
          view.documentId !== item.documentId
        )
          return denied();
        if (!sameHostedTarget(view, item) || view.headRevisionId !== item.revisionId)
          throw new SearchStopped('changed');
        const body = reference ? referenceSearchBody(view.body) : view.body;
        const found = findSnapshotPassages(body, page.query, start, limit - hits.length);
        hits = [...hits, ...found.passages.map((passage) => ({ item, passage }))];
        if (!start) checked++;
        if (found.next !== null) next = { cursor, remaining, checked, start: found.next };
        else {
          next = remaining.length > 1 || cursor ? { cursor, remaining: remaining.slice(1), start: 0, checked } : null;
        }
      }
      update(progress());
    }
  } catch (error) {
    if (!active()) return;
    const issue = error instanceof SearchStopped ? error.issue : 'unavailable';
    if (issue === 'denied') return denied();
    update({ ...progress(), issue });
  }
}
