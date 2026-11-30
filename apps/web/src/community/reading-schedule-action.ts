import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { readingScheduleCommandSchema, type ReadingScheduleSave } from './reading-schedule';

export const saveRealmReadingSchedule = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(readingScheduleCommandSchema, input))
  .handler(async ({ data }): Promise<ReadingScheduleSave> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.subject) return 'denied';

    try {
      const route = kernelClient().realms({ realmId: data.realmId });
      const command = { readingSchedule: data.readingSchedule };
      const result = await route.patch(command as Parameters<typeof route.patch>[0] & typeof command, {
        headers: {
          authorization,
          'if-match': JSON.stringify(data.head),
          'idempotency-key': JSON.stringify(data.key),
        },
      });
      if (result.status === 401 || result.status === 403 || result.status === 404) return 'denied';
      if (result.status === 409 || result.status === 412) return 'conflict';
      if (result.status === 400 || result.status === 422) return 'invalid';
      if (result.error || result.data?.realm.realmId !== data.realmId) return 'unavailable';
      return 'saved';
    } catch {
      return 'unavailable';
    }
  });
