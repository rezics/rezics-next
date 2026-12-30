import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { preparedPrivateReaderOrigin, samePrivateReader, type PrivateReaderOrigin } from './private-reader-origin';
import { caseId } from './triage-model';

export const inspectRestrictedOriginal = createServerFn({ method: 'POST' })
  .validator((input: { reportId: string; origin: PrivateReaderOrigin }) => {
    if (!input?.origin || typeof input.reportId !== 'string' || !caseId.test(input.reportId))
      throw new Error('Invalid case');
    return input;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || !samePrivateReader(data.origin, await preparedPrivateReaderOrigin(request, authorization)))
      return null;
    const result = await kernelClient()
      .reports({ id: data.reportId })
      .$inspectRestricted.post(
        {},
        {
          headers: { authorization },
          fetch: { cache: 'no-store', signal: request.signal },
        },
      );
    if (result.error || result.data?.reportId !== data.reportId) return null;
    return { revisionId: result.data.revisionId, text: result.data.text };
  });
