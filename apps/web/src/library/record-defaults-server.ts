import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { AudienceDefaults } from './record-audience';

export const readRecordDefaults = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ accountId: string; choices: AudienceDefaults } | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
    const accountId = sessionSubject(request);
    const authorization = viewerCredential(request);
    if (!accountId || !authorization) return null;
    const result = await kernelClient()
      .accounts({ accountId })
      .preferences.get({ headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store' } });
    if (result.error || !result.data) return null;
    return { accountId, choices: result.data.shelf?.recordAudiences ?? {} };
  },
);
