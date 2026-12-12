import { isPlatformClosedError } from '@rezics/client';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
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
