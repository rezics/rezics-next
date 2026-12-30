import { searchSessionOwner } from './search-session-owner';
import type { SessionEnv } from '../session/client';

export type ScopedSearchReader = Readonly<{
  owner: string;
  principal: string;
  authorization?: string;
}>;

/** Prepare the current cookie-backed reader once; callers use its credential and subject together. */
export async function readScopedSearchReader(request: Request): Promise<ScopedSearchReader | undefined> {
  const { env } = await import('cloudflare:workers');
  const session = await import('../session/request');
  const { setResponseHeader } = await import('@tanstack/react-start/server');
  setResponseHeader('Cache-Control', 'private, no-store');
  try {
    if (await session.prepareSession(request, env as Partial<SessionEnv>)) return undefined;
  } catch (error) {
    // The cookie or its CSRF binding may have changed between choosing a facet and posting it.
    const { MediaProblem } = await import('../media/kernel');
    if (error instanceof MediaProblem && [401, 403].includes(error.problem.status)) return undefined;
    throw error;
  }
  const principal = session.sessionSubject(request);
  const authorization = session.viewerCredential(request);
  if (!principal && !authorization) {
    const { carriesSession } = await import('../session/csrf');
    if (carriesSession(request)) return undefined;
    return { owner: searchSessionOwner({ state: 'signed-out', subject: null })!, principal: 'anonymous' };
  }
  if (!principal || !authorization) return undefined;
  const owner = searchSessionOwner({ state: 'signed-in', subject: principal });
  return owner ? { owner, principal, authorization } : undefined;
}
