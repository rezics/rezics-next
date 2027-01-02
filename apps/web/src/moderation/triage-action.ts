import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withVerificationDeadline } from '../account-verification/deadline';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { moderationCommandHeaders, validateModerationKey } from './command-intent';
import { preparedPrivateReaderOrigin, samePrivateReader, type PrivateReaderOrigin } from './private-reader-origin';
import { caseId, triageCase, type TriageCase } from './triage-model';

export type TriageChange = Parameters<ReturnType<KernelClient['reports']>['$triage']['post']>[0];
type Input = {
  reportId: string;
  origin: PrivateReaderOrigin;
  command?: { key: string; change: TriageChange };
};
export type TriageResult =
  | { state: 'current'; record: TriageCase; canWrite: boolean }
  | { state: 'conflict' | 'denied' | 'uncertain' | 'unavailable' | 'saved' };

export const updateTriage = createServerFn({ method: 'POST' })
  .validator((input: Input): Input => {
    if (!input || typeof input.reportId !== 'string' || !caseId.test(input.reportId) || !input.origin)
      throw new Error('Invalid report');
    if (input.command) validateModerationKey(input.command.key);
    return input;
  })
  .handler(async ({ data }): Promise<TriageResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || !samePrivateReader(data.origin, await preparedPrivateReaderOrigin(request, authorization)))
      return { state: 'denied' };
    const report = kernelClient().reports({ id: data.reportId });
    if (data.command) {
      const { change, key } = data.command;
      const result = await withVerificationDeadline(
        (signal) =>
          report.$triage.post(change, {
            headers: moderationCommandHeaders(authorization, key),
            fetch: { signal, redirect: 'manual' },
          }),
        request.signal,
      );
      if (result.status === 409 || result.status === 422) return { state: 'conflict' };
      if ([400, 401, 403, 404].includes(result.status)) return { state: 'denied' };
      if (result.error || result.data?.reportId !== data.reportId || result.data.revision !== change.revision + 1)
        return { state: 'uncertain' };
    }
    // Preserve a verified write receipt even when the subsequent inspection cannot be read.
    const unavailable = data.command ? { state: 'saved' as const } : { state: 'unavailable' as const };
    try {
      const current = await withVerificationDeadline(
        (signal) =>
          report.get({
            headers: { authorization },
            fetch: { cache: 'no-store', signal, redirect: 'manual' },
          }),
        request.signal,
      );
      const entry = current.data?.report;
      const inspection = current.data?.inspection;
      if (current.status >= 500) return unavailable;
      if (current.error || !entry || entry.id !== data.reportId || 'targetAvailability' in entry || !inspection)
        return { state: 'denied' };
      return {
        state: 'current',
        record: triageCase(entry.triage, inspection.notes),
        canWrite: entry.outcome === null && inspection.viewer.canDismiss,
      };
    } catch {
      return unavailable;
    }
  });
