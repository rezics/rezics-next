import type { KernelClient } from '@rezics/client';

export type OwnVoteReadback =
  | { kind: 'current'; audience: 'private' | 'public'; units: number; revision: number; at: string }
  | { kind: 'cleared' }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

/** Read exactly the original Subject/question pair. A public figure never participates. */
export async function readOriginalOwnVote(
  client: KernelClient,
  authorization: string,
  targetId: string,
  questionId: string,
  after: 'PUT' | 'DELETE' | 'REVIEW',
  signal?: AbortSignal,
): Promise<OwnVoteReadback> {
  try {
    const result = await client
      .subjects({ id: targetId })
      .ratings({ questionId })
      .vote.get({
        headers: { authorization },
        fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
      });
    if (result.status === 404) return after === 'DELETE' ? { kind: 'cleared' } : { kind: 'missing' };
    if (result.status !== 200 || !result.data) return { kind: 'unavailable' };
    const { audience, units, revision, at } = result.data;
    if (audience !== 'public' && audience !== 'private') return { kind: 'unavailable' };
    return Number.isSafeInteger(units) && Number.isSafeInteger(revision) && typeof at === 'string'
      ? { kind: 'current', audience, units, revision, at }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export function commandOutcome(status: number, error: unknown): 'acknowledged' | 'rejected' | 'uncertain' {
  if (status === 200 || status === 204) return 'acknowledged';
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : null;
  if (status === 0 || status >= 500 || code === 'atomic_guard_unavailable' || error instanceof TypeError)
    return 'uncertain';
  return 'rejected';
}
