import type { SessionEnv } from '../session/client';
import { carriesSession } from '../session/csrf';
import { readSessionIdentity } from '../session/state';
import { discussionReaderSession } from './discussion-reader-session';

/** A sign-in racing a guest request cannot switch the list to an anonymous reply stream. */
export async function discussionListReader(request: Request, env: Partial<SessionEnv>, viewerId: string | null) {
  if (request.headers.has('authorization')) return { kind: 'denied' } as const;
  if (viewerId !== null) return discussionReaderSession(request, env, viewerId);
  if (carriesSession(request)) {
    const reader = await readSessionIdentity(request, env);
    if (reader.state !== 'signed-out') return { kind: 'unavailable' } as const;
  }
  return { kind: 'ready', authorization: undefined } as const;
}
