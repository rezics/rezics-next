import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { SessionEnv } from '../../session/client';
import type { ProgressionEarnedSummaryData } from './progression-earned-summary';

export const contributionProgressGate = 'contribution_progress';

export type ContributionProgressRead = ProgressionEarnedSummaryData | { admission: 'unavailable' };

export const readContributionProgress = createServerFn({ method: 'GET' })
  .validator((subject: unknown) => {
    if (typeof subject !== 'string' || !subject || subject.length > 256) throw new Error('Invalid viewer');
    return subject;
  })
  .handler(async ({ data: expected }): Promise<ContributionProgressRead> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    try {
      const { env } = await import('cloudflare:workers');
      const { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } =
        await import('../../session/request');
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      if (
        !authorization ||
        sessionSubject(request) !== expected ||
        requestCsrfToken(request) !== request.headers.get('X-CSRF-Token')
      )
        return { admission: 'closed' };

      const { readAdmittedResult } = await import('../../kernel/exposure');
      const gate = await readAdmittedResult(authorization);
      if (gate.state === 'unavailable') return { admission: 'unavailable' };
      if (gate.state !== 'ready' || !gate.admitted.includes(contributionProgressGate)) return { admission: 'closed' };

      const { kernelClient } = await import('../../kernel/client');
      const { readWithin } = await import('../../kernel/read-deadline');
      const client = kernelClient(undefined, authorization);
      const result = await readWithin(
        (signal) => client.contributionProgress.get({ fetch: { signal } }),
        request.signal,
        2_000,
      );
      if (!result.error && result.status === 200 && result.data) return result.data;
      return { admission: [401, 403, 404].includes(result.status) ? 'closed' : 'unavailable' };
    } catch {
      return { admission: 'unavailable' };
    }
  });
