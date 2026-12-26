import { storyAccountId } from './identities';

type Episode = { transactionId: string; audience: 'private' | 'public' };
const episodes = new WeakMap<object, Map<string, Episode>>();

export function storyFollowIsPublic(visit: object, targetId: string) {
  return episodes.get(visit)?.get(targetId)?.audience === 'public';
}

/** Keep point reads and conditional edits on the same episode for this story visit. */
export async function storyFollowPoint(
  visit: object,
  request: Request,
  follow: { targetId: string; state: string; [key: string]: unknown },
  initial: Episode['audience'] = 'private',
  loseReply = false,
) {
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  const records = episodes.get(visit) ?? new Map<string, Episode>();
  episodes.set(visit, records);
  const { targetId } = follow;
  const active = follow.state === 'following';
  const current = records.get(targetId);
  if (request.method === 'PATCH') {
    const body = (await request.json()) as Partial<Episode>;
    if (
      !active ||
      !current ||
      body.transactionId !== current.transactionId ||
      (body.audience !== 'private' && body.audience !== 'public')
    )
      return { status: 409, code: 'conflict' };
    current.audience = body.audience;
    return loseReply ? { status: 503, code: 'unavailable' } : { status: 200 };
  }
  if (!active) records.delete(targetId);
  else if (!current) {
    const value = new URL(request.url).searchParams.get('audience');
    records.set(targetId, {
      transactionId: crypto.randomUUID(),
      audience: value === 'public' || value === 'private' ? value : initial,
    });
  }
  return {
    status: 200,
    follow: { ...follow, ownerId: storyAccountId(), ...(request.method === 'GET' ? records.get(targetId) : {}) },
  };
}
