import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../kernel/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { SessionEnv } from '../session/client';
import {
  loadShellCommunities,
  loadSelectedFollows,
  shellFollowTypes,
  SHELL_PIN_LIMIT,
  type ShellCommunities,
} from './community-navigation';

async function reader() {
  setResponseHeader('cache-control', 'private, no-store');
  const { env } = await import('cloudflare:workers');
  const request = getRequest();
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  const subject = sessionSubject(request);
  const authorization = viewerCredential(request);
  if (!subject || !authorization) return null;
  return { subject, authorization, locale: requestLocale(request) ?? 'en', signal: request.signal };
}

export const readShellCommunities = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(v.pipe(v.array(v.picklist(shellFollowTypes)), v.maxLength(shellFollowTypes.length)), input),
  )
  .handler(async ({ data }): Promise<ShellCommunities | null> => {
    const current = await reader();
    if (!current) return null;
    const { subject, authorization, locale } = current;
    return {
      subject,
      locale,
      ...(await loadShellCommunities(kernelClient(), authorization, [...new Set(data)], locale)),
    };
  });

export const readSidebarPins = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(v.pipe(v.array(v.pipe(v.string(), v.uuid())), v.maxLength(SHELL_PIN_LIMIT)), input),
  )
  .handler(async ({ data }) => {
    const current = await reader();
    if (!current) return null;
    const { subject, authorization, locale, signal } = current;
    const items = await loadSelectedFollows(
      kernelClient(locale, authorization),
      subject,
      locale,
      [...new Set(data)],
      signal,
    );
    return { subject, locale, items };
  });

export const readDynamicSection = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(v.picklist(['owned', 'joined', 'updates']), input))
  .handler(async ({ data }) => {
    const current = await reader();
    if (!current) return null;
    const { subject, authorization, locale, signal } = current;
    const { readSidebarSource } = await import('./sidebar-sources');
    return {
      subject,
      locale,
      items: await readSidebarSource(kernelClient(locale), data, authorization, locale, signal),
    };
  });
