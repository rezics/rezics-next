import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { realmPlace } from '../../community/realm-community/discussion-address';
import { kernelClient, requestLocale } from '../../kernel/client';
import { operationIsAdmitted } from '../../kernel/exposure';
import { readWithin } from '../../kernel/read-deadline';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readMixedSource, type MixedSource } from './mixed-reader';

const input = v.strictObject({
  ids: v.pipe(
    v.array(v.custom<string>(realmPlace)),
    v.minLength(1),
    v.maxLength(4),
    v.check((ids) => new Set(ids).size === ids.length),
  ),
  reader: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  locale: v.picklist(locales),
});

export const loadMixedDiscussions = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<{ reader: string; locale: string; sources: MixedSource[] } | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if ((requestLocale(request) ?? 'en') !== data.locale || (await prepareSession(request, env as Partial<SessionEnv>)))
      return null;
    const reader = sessionSubject(request);
    const credential = viewerCredential(request);
    if (!reader || reader !== data.reader || !credential) return null;
    const { readAdmitted } = await import('../../kernel/exposure');
    const admitted = await readAdmitted(credential);
    if (!operationIsAdmitted('follow.list', admitted) || !operationIsAdmitted('follow.get', admitted)) return null;
    const client = kernelClient(data.locale, credential);
    const sources = await Promise.all(
      data.ids.map(async (id): Promise<MixedSource> => {
        try {
          return await readWithin((signal) => readMixedSource(client, reader, id, signal), request.signal, 5_000);
        } catch {
          request.signal.throwIfAborted();
          return { state: 'unavailable', id };
        }
      }),
    );
    return { reader, locale: data.locale, sources };
  });
