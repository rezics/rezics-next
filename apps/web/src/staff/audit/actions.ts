import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { loadAudit, parseAuditQuery, type AuditResult } from './data';

type AuditRead = { origin: PrivateReaderOrigin; result: AuditResult } | null;

export const readStaffAudit = createServerFn({ method: 'GET' })
  .validator(parseAuditQuery)
  .handler(async ({ data }): Promise<AuditRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await withVerificationDeadline(() => prepareSession(request, env as Partial<SessionEnv>), request.signal);
    const authorization = viewerCredential(request);
    const origin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !origin || !hasKernelOrigin()) return null;
    const result = await loadAudit(kernelClient(), authorization, data, request.signal);
    if (result.state === 'ready') {
      if (result.page.viewerId !== origin.subject) return null;
      // The overview never receives private decision text or grant details.
      if (data.limit === 4) {
        result.page.next = null;
        result.page.items = result.page.items.map((item) => ({
          ...item,
          reason: null,
          role: null,
          permissions: [],
          omitted: 0,
          tier: null,
          revision: null,
          subjectRole: null,
        }));
      }
    }
    return { origin, result };
  });
