import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { resolveRealmApps } from '../realm-app-directory';
import { changeRealmApps, realmAppsCommand, type RealmAppsResult } from './apps-command';

export const saveRealmApps = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(realmAppsCommand, input))
  .handler(async ({ data }): Promise<RealmAppsResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const credential = viewerCredential(request);
    if (!credential || sessionSubject(request) !== data.subject) return { kind: 'denied' };
    return changeRealmApps(kernelClient(undefined, credential), data, (input) =>
      resolveRealmApps(input, request.signal),
    );
  });
