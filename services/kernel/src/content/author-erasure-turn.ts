import type { OperationProgress } from './operation-contract.ts';

export type Boundary = Readonly<{ at: string; id: string }>;
export type ErasureCursor = Readonly<{
  phase: 'logical' | 'cleanup' | 'complete';
  progress: OperationProgress;
  denied: boolean;
  committed: Boundary;
  page: Boundary;
  post: number;
  after: Boundary | null;
  pending: readonly string[];
  purge: readonly string[];
  lastPurged: string | null;
}>;

export function initialErasureCursor(operationId: string, empty: boolean): ErasureCursor {
  const first = { at: '-infinity', id: operationId };
  return {
    phase: empty ? 'complete' : 'logical',
    progress: { processedPosts: 0, erasedRevisions: 0, steps: 0 },
    denied: false,
    committed: first,
    page: first,
    post: 0,
    after: null,
    pending: [],
    purge: [],
    lastPurged: null,
  };
}

type Post = { post_id: string; at: string };
const position = (post: Post) => ({ at: post.at, id: post.post_id });
function count(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Operation counter overflow');
  return value;
}

/** A refused page counts as a decision but can never enlarge the cleanup prefix. */
export function decideErasurePage(
  current: ErasureCursor,
  posts: readonly Post[],
  revisions: number | null,
  upperId: string,
): ErasureCursor {
  const last = posts.at(-1);
  if (current.phase !== 'logical' || !last || posts.length > 100) throw new Error('Invalid erasure decision');
  const denied = revisions === null;
  if (!denied && posts.length < 100 && last.post_id !== upperId) throw new Error('Frozen erasure endpoint unavailable');
  const progress = {
    steps: count(current.progress.steps + 1),
    processedPosts: count(current.progress.processedPosts + (denied ? 0 : posts.length)),
    erasedRevisions: count(current.progress.erasedRevisions + count(revisions ?? 0)),
  };
  const phase = denied || last.post_id === upperId ? (progress.processedPosts ? 'cleanup' : 'complete') : 'logical';
  return { ...current, phase, progress, denied, committed: denied ? current.committed : position(last) };
}

type Cleanup = {
  revisions(postId: string, after: Boundary | null): Promise<readonly { at: string; revision_id: string }[]>;
  media(postId: string, revisionId: string): Promise<readonly { media_id: string }[]>;
  savePrefix(cursor: ErasureCursor): Promise<void>;
};

/** One bounded turn. Command receipts recover the unacknowledged block.
 * An acknowledged prefix always ends before the first failed command. */
export async function cleanupTurn(
  start: ErasureCursor,
  posts: readonly Post[],
  commands: Cleanup,
  recovering = false,
): Promise<ErasureCursor> {
  if (start.phase !== 'cleanup' || start.purge.length || start.post >= posts.length || posts.length > 100)
    throw new Error('Invalid cleanup continuation');
  let cursor = start;
  try {
    // Commit the recovered command before another independent failure
    // can spend its remaining retry allowance.
    const limit = recovering ? 1 : 32;
    for (let used = 0; used < limit; used++) {
      const post = posts[cursor.post]!;
      const revisionId = cursor.pending[0];
      let complete = false;
      if (revisionId === undefined) {
        const rows = await commands.revisions(post.post_id, cursor.after);
        const last = rows.at(-1);
        if (last) {
          cursor = {
            ...cursor,
            after: rows.length === 100 ? { at: last.at, id: last.revision_id } : null,
            pending: rows.map((row) => row.revision_id),
          };
        } else complete = true;
      } else {
        const media = await commands.media(post.post_id, revisionId);
        const pending = cursor.pending.slice(1);
        // Erased=true alone is not storage evidence. Only an acknowledged
        // deletion of this immutable media ID can suppress a repeated purge.
        const purge = media.map((row) => row.media_id).filter((id) => id !== cursor.lastPurged);
        cursor = { ...cursor, pending, purge };
        complete = pending.length === 0 && !cursor.after;
      }
      if (complete) {
        cursor = { ...cursor, post: cursor.post + 1, after: null };
        if (cursor.post === posts.length) {
          cursor = { ...cursor, post: 0, page: position(post) };
          if (!cursor.purge.length && post.post_id === cursor.committed.id) cursor = finish(cursor);
          break;
        }
      }
      if (cursor.purge.length) break;
    }
  } catch (error) {
    if (cursor !== start) await commands.savePrefix(cursor);
    throw error;
  }
  return cursor;
}

function finish(cursor: ErasureCursor): ErasureCursor {
  return { ...cursor, phase: 'complete', lastPurged: null };
}

export function acknowledgePurge(
  cursor: ErasureCursor,
  result: { mediaId: string; outcome: 'purged' | 'already_absent' | 'fenced' },
): ErasureCursor {
  if (
    cursor.phase !== 'cleanup' ||
    !cursor.purge.length ||
    result.mediaId !== cursor.purge[0] ||
    (result.outcome !== 'purged' && result.outcome !== 'already_absent')
  )
    throw new Error('Committed media purge is fenced');
  const next = {
    ...cursor,
    purge: cursor.purge.slice(1),
    lastPurged: result.outcome === 'purged' ? result.mediaId : null,
  };
  return !next.purge.length && next.page.id === next.committed.id ? finish(next) : next;
}
