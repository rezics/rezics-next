import type { OperationProgress } from './operation-contract.ts';

export type Boundary = Readonly<{ at: string; id: string }>;
export type ErasureCursor = Readonly<{
  phase: 'logical' | 'complete';
  progress: OperationProgress;
  denied: boolean;
  committed: Boundary;
}>;

export function initialErasureCursor(operationId: string, empty: boolean): ErasureCursor {
  const first = { at: '-infinity', id: operationId };
  return {
    phase: empty ? 'complete' : 'logical',
    progress: { processedPosts: 0, movedPosts: 0, steps: 0 },
    denied: false,
    committed: first,
  };
}

type Post = { post_id: string; at: string };
const position = (post: Post) => ({ at: post.at, id: post.post_id });
function count(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Operation counter overflow');
  return value;
}

/** A refusal ends the operation after the previously committed prefix. */
export function decideErasurePage(
  current: ErasureCursor,
  posts: readonly Post[],
  moved: number | null,
  upperId: string,
): ErasureCursor {
  const last = posts.at(-1);
  if (current.phase !== 'logical' || !last || posts.length > 100) throw new Error('Invalid erasure decision');
  const denied = moved === null;
  if (!denied && posts.length < 100 && last.post_id !== upperId) throw new Error('Frozen erasure endpoint unavailable');
  const progress = {
    steps: count(current.progress.steps + 1),
    processedPosts: count(current.progress.processedPosts + (denied ? 0 : posts.length)),
    movedPosts: count(current.progress.movedPosts + count(moved ?? 0)),
  };
  const phase = denied || last.post_id === upperId ? 'complete' : 'logical';
  return { ...current, phase, progress, denied, committed: denied ? current.committed : position(last) };
}

