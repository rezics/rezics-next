import type { KernelClient } from '@rezics/client';
import { changesFailure } from './subject-changes-detail';

type RevisionHeaders = { authorization?: string; 'rezics-session-token'?: string };

/** Resolve the public destination and the reader's revision list against the same Subject.
 * Only the list receives the reader credential. No privileged redirect can supply the public title. */
export async function readRevisionWindow(
  client: KernelClient,
  id: string,
  headers: RevisionHeaders,
  limit: 3 | 20,
  cursor?: string,
) {
  const session = headers['rezics-session-token'];
  const [current, revisions] = await Promise.all([
    client.subjects({ id }).get({
      fetch: { redirect: 'manual', cache: 'no-store' },
      ...(session ? { headers: { 'rezics-session-token': session } } : {}),
    }),
    client
      .subjects({ id })
      .revisions.get({
        query: { limit, ...(cursor !== undefined ? { cursor } : {}) },
        headers,
        fetch: { cache: 'no-store', redirect: 'manual' },
      })
      .catch(() => null),
  ]);
  if (current.status !== 200 || !current.data) {
    const failure = changesFailure(current.status, current.error?.value);
    return { ...failure, ...(['missing', 'denied'].includes(failure.kind) ? { scope: 'subject' as const } : {}) };
  }
  if (current.data.subject.id !== id) return { kind: 'unavailable', scope: 'subject' } as const;
  return { kind: 'ready' as const, current: current.data, revisions };
}
