import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { acceptLanguage, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { bookRealmHomeCursor, readBookRealmHome } from './book-realm-placement-read';

export const readBookRealmHomePlacements = createServerFn({ method: 'GET' })
  .validator((data: unknown) =>
    v.parse(v.strictObject({ work: v.pipe(v.string(), v.uuid()), cursor: v.optional(bookRealmHomeCursor) }), data),
  )
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const origin = (env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN;
    const locale = requestLocale(request);
    return readBookRealmHome(
      fetch,
      data.work,
      origin,
      viewerCredential(request),
      sessionSubject(request),
      locale === undefined ? undefined : acceptLanguage(locale),
      request.signal,
      data.cursor,
    );
  });
