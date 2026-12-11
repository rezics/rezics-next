import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../../kernel/client';
import { operationIsAdmitted } from '../../kernel/exposure';
import type { SessionEnv } from '../../session/client';
import { locales } from '../../paraglide/runtime.js';
import { readSelectedRealm, type RealmRead } from './realm-reader';

const input = v.strictObject({
  realmId: v.pipe(v.string(), v.uuid()),
  subject: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  locale: v.picklist(locales),
});
export const readFollowingRealm = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<RealmRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const unavailable: RealmRead = { ...data, result: { state: 'unavailable' } };
    if ((requestLocale(request) ?? 'en') !== data.locale) return unavailable;
    return readSelectedRealm(kernelClient(), request, env as Partial<SessionEnv>, data, async (authorization) => {
      const { readAdmitted } = await import('../../kernel/exposure');
      return operationIsAdmitted('follow.list', await readAdmitted(authorization));
    });
  });
