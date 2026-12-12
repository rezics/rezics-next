import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { discussionCursor, realmPlace } from '../../community/realm-community/discussion-address';
import { kernelClient, requestLocale } from '../../kernel/client';
import { operationIsAdmitted } from '../../kernel/exposure';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { mixedCredential, mixedSourceReads, readerDenied, readMixedSource, type MixedSource } from './mixed-reader';

const point = v.strictObject({
  id: v.custom<string>(realmPlace),
  position: v.union([
    v.literal('latest'),
    v.literal('end'),
    v.strictObject({ cursor: v.custom<string>(discussionCursor) }),
  ]),
});
const input = v.strictObject({
  points: v.pipe(
    v.array(point),
    v.minLength(1),
    v.maxLength(4),
    v.check((points) => new Set(points.map(({ id }) => id)).size === points.length),
  ),
  reader: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  locale: v.picklist(locales),
});

export const loadMixedDiscussions = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<{ reader: string; locale: string; sources: MixedSource[] } | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { reader, locale, points } = data;
    if ((requestLocale(request) ?? 'en') !== locale) return null;
    const credential = await mixedCredential(request, env as Partial<SessionEnv>, reader);
    if (!credential) return null;
    const { readAdmittedResult } = await import('../../kernel/exposure');
    const { state, admitted } = await readAdmittedResult(credential);
    const unavailable = (id: string): MixedSource => ({ state: 'unavailable', id });
    if (state === 'unavailable') return { reader, locale, sources: points.map(({ id }) => unavailable(id)) };
    if (!operationIsAdmitted('follow.list', admitted) || !operationIsAdmitted('follow.get', admitted)) return null;
    const client = kernelClient(locale, credential);
    const read = mixedSourceReads(request.signal);
    try {
      const sources = await Promise.all(
        points.map(
          async ({ id, position }) =>
            (await read((signal) => readMixedSource(client, reader, id, position, signal))) ?? unavailable(id),
        ),
      );
      return { reader, locale, sources };
    } catch (error) {
      if (readerDenied(error)) return null;
      throw error;
    }
  });
