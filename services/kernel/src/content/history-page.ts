import type { KeyRing } from '../tokens/seal.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { MAX_DOCUMENT_BYTES } from './document-limits.ts';
import type { Anchored, AnchoredPosition, Page, ReadContext } from './model.ts';
import type { ItemView, PostEntry, RevisionView } from './reads.ts';
import { measurePostHistoryPhase } from '../request/post-history-phase.ts';

type RevisionKey = Readonly<{ at: string; id: string }>;

/** A native disclosure retains its original observations. Revalidation prepares
 * current Access evidence for those observations.
 */
export type HistoryPostObservation = Readonly<{
  initial: Anchored<PostEntry | null>;
  bodyBytes?: number;
  current(): Promise<Anchored<PostEntry | null>>;
}>;

export type NativePostRevisionPage = Page<RevisionView> &
  Readonly<{
    /** Exact native posts, in the same order as entries; no second hydration. */
    posts: readonly ItemView[];
    /** The initially observed current head, kept distinct from every selected revision. */
    currentHead: PostEntry;
    anchors: readonly AnchoredPosition[];
    /** Recheck the retained source and exact selected reads after page enrichment. */
    revalidate(): Promise<boolean>;
  }>;

type Dependencies = Readonly<{
  tokens: KeyRing;
  now(): number;
  observe(revisionId?: string): Promise<HistoryPostObservation>;
  select(
    after: RevisionKey | null,
    limit: number,
  ): Promise<Anchored<Readonly<{ candidates: readonly RevisionKey[]; nextKey: RevisionKey | null }>>>;
  unavailable(): never;
}>;

function postWitness(value: PostEntry | null): string {
  if (!value) return 'null';
  return JSON.stringify({
    id: value.id,
    threadId: value.threadId,
    route: value.route,
    revisionId: 'revisionId' in value ? value.revisionId : null,
    authorId: 'authorId' in value ? value.authorId : null,
    parentId: value.parentId,
    licence: 'licence' in value ? value.licence : null,
    subjectIds: 'subjectIds' in value ? value.subjectIds : [],
    boardId: 'boardId' in value ? value.boardId : null,
    visibility: 'visibility' in value ? value.visibility : null,
    securityRevision: 'securityRevision' in value ? value.securityRevision : null,
    availability: value.availability,
    createdAt: 'createdAt' in value ? value.createdAt : null,
    revisedAt: 'revisedAt' in value ? value.revisedAt : null,
    sha256: 'sha256' in value ? value.sha256 : null,
    mediaIds: 'mediaIds' in value ? value.mediaIds : [],
    presentation: value.availability === 'available' ? value.presentation : undefined,
    voteCitation: 'voteCitation' in value ? value.voteCitation : null,
    ...('voteCitations' in value ? { voteCitations: value.voteCitations } : {}),
  });
}

/** One raw native page. Candidate keys never grant disclosure, and a sparse
 * page never causes a refill or moves the cursor beyond the admitted frontier.
 * All callbacks are bound by reads.ts to the ordinary native source authority.
 */
export async function readNativePostRevisionPage(
  dependencies: Dependencies,
  input: Readonly<{
    threadId: string;
    postId: string;
    context: ReadContext;
    cursor?: string;
    limit: number;
    limitBodyBytes?: boolean;
  }>,
): Promise<NativePostRevisionPage> {
  const { limit, threadId, postId, context, cursor } = input;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Page limit must be 1 to 100');
  const source = await dependencies.observe();
  const initial = source.initial;
  if (!initial.value) return dependencies.unavailable();
  const binding: CursorBinding = {
    operation: 'content.revisions',
    parameters: { threadId, postId, viewer: context.actor.kind === 'account' ? context.actor.accountId : null },
  };
  let after: RevisionKey | null = null;
  if (cursor !== undefined) {
    const decoded = decodeCursor(dependencies.tokens, binding, cursor, dependencies.now());
    if (
      !decoded.ok ||
      decoded.epoch !== initial.anchor.epoch ||
      decoded.after.length !== 2 ||
      typeof decoded.after[0] !== 'string' ||
      typeof decoded.after[1] !== 'string'
    )
      throw new TypeError('Invalid content cursor');
    after = { at: decoded.after[0], id: decoded.after[1] };
  }

  const anchors = [initial.anchor];
  const selected =
    initial.value.availability === 'available'
      ? await dependencies.select(after, limit)
      : { value: { candidates: [], nextKey: null }, anchor: initial.anchor };
  if (selected.anchor.epoch !== initial.anchor.epoch) return dependencies.unavailable();
  anchors.push(selected.anchor);
  const observed: { key: RevisionKey; current: HistoryPostObservation['current']; witness: string }[] = [];
  const posts: ItemView[] = [];
  const entries: RevisionView[] = [];
  let frontier: RevisionKey | null = null;
  let hasMore = selected.value.nextKey !== null;
  let remainingBytes = input.limitBodyBytes ? MAX_DOCUMENT_BYTES : Infinity;
  for (const key of selected.value.candidates) {
    if (remainingBytes === 0) {
      hasMore = true;
      break;
    }
    const { initial: candidate, current, bodyBytes } = await dependencies.observe(key.id);
    anchors.push(candidate.anchor);
    if (candidate.anchor.epoch !== initial.anchor.epoch) return dependencies.unavailable();
    const value = candidate.value;
    if (!value) {
      // Hidden and erased keys still consume their raw slots.
      frontier = key;
      continue;
    }
    if (
      !('revisionId' in value) ||
      value.availability === 'withheld' ||
      value.id !== postId ||
      value.threadId !== threadId ||
      value.revisionId !== key.id
    )
      return dependencies.unavailable();
    // The authorized cut also needs final authority. Keep its witness, without
    // retaining its body or consuming its key until the next page.
    observed.push({ key, current, witness: postWitness(value) });
    if (input.limitBodyBytes && value.availability === 'available') {
      if (bodyBytes === undefined || bodyBytes <= 0 || bodyBytes > MAX_DOCUMENT_BYTES)
        throw new Error('Invalid admitted History body size');
      if (bodyBytes > remainingBytes) {
        hasMore = true;
        break;
      }
      remainingBytes -= bodyBytes;
    }
    frontier = key;
    posts.push(value as ItemView);
    const {
      revisionId,
      id,
      parentId: _parentId,
      visibility: _visibility,
      securityRevision: _securityRevision,
      ...revision
    } = value;
    entries.push({ ...revision, id: revisionId, itemId: id, createdAt: key.at });
  }
  const revalidate = async () => {
    for (const { key, current, witness } of observed) {
      const renewed = await current();
      anchors.push(renewed.anchor);
      const value = renewed.value;
      if (
        !value ||
        renewed.anchor.epoch !== initial.anchor.epoch ||
        !('revisionId' in value) ||
        value.availability === 'withheld' ||
        value.id !== postId ||
        value.threadId !== threadId ||
        value.revisionId !== key.id ||
        postWitness(value) !== witness
      )
        return false;
    }
    // Empty, removed and sparse pages retain the same source observation.
    const currentSource = await source.current();
    anchors.push(currentSource.anchor);
    return (
      currentSource.value !== null &&
      currentSource.anchor.epoch === initial.anchor.epoch &&
      postWitness(currentSource.value) === postWitness(initial.value)
    );
  };
  if (!(await measurePostHistoryPhase('revision_currentness', revalidate))) return dependencies.unavailable();
  return {
    entries,
    posts,
    currentHead: initial.value,
    anchors,
    anchor: anchors.at(-1) ?? initial.anchor,
    revalidate,
    nextCursor:
      hasMore && frontier
        ? encodeCursor(
            dependencies.tokens,
            binding,
            { epoch: initial.anchor.epoch, after: [frontier.at, frontier.id] },
            dependencies.now(),
          )
        : null,
  };
}
