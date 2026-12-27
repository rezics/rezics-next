import { isPlatformClosedError } from '@rezics/client';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
import { carriesSession } from '../session/csrf';
import { readSessionIdentity } from '../session/state';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

/** A failure here precedes any private position command, including a retry of an uncertain write. */
export async function discussionReaderSession(request: Request, env: Partial<SessionEnv>, viewerId: string) {
  try {
    request.signal.throwIfAborted();
    if (await prepareSession(request, env)) return { kind: 'denied' } as const;
    request.signal.throwIfAborted();
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== viewerId) return { kind: 'denied' } as const;
    return { kind: 'ready', authorization } as const;
  } catch (error) {
    if (
      isPlatformClosedError(error) ||
      (error instanceof MediaProblem && [401, 403, 404].includes(error.problem.status))
    )
      return { kind: 'denied' } as const;
    return { kind: 'unavailable' } as const;
  }
}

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
