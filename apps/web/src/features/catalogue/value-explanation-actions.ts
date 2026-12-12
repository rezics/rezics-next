import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import {
  readAnonymousValueSubject,
  readValueAddress,
  readValueExplanation,
  valueRequest,
  type ValueAddressRead,
  type ValueRead,
} from './value-explanation';

export const loadValueAddress = createServerFn({ method: 'POST', strict: false })
  .validator(valueRequest)
  .handler(async ({ data }): Promise<ValueAddressRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const { prepareSession, viewerCredential } = await import('../../session/request');
    const { kernelClient } = await import('../../kernel/client');
    const request = getRequest();
    await prepareSession(request, env as Partial<import('../../session/client').SessionEnv>);
    return readValueAddress(kernelClient(data.locale), data, viewerCredential(request) ?? undefined);
  });

export const loadValueExplanation = createServerFn({ method: 'POST', strict: false })
  .validator(valueRequest)
  .handler(async ({ data }): Promise<ValueRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
    const { kernelClient } = await import('../../kernel/client');
    const { loadReader } = await import('../../subject/load-reader');
    const request = getRequest();
    await prepareSession(request, env as Partial<import('../../session/client').SessionEnv>);
    const authorization = viewerCredential(request);
    const reader = sessionSubject(request);
    // The observation only refuses a changed reader; the prepared request still authenticates every read.
    if (
      ((data.cursor !== undefined || data.session !== undefined) && data.expectedReader === undefined) ||
      (data.expectedReader !== undefined &&
        (data.expectedReader === null ? !!reader || !!authorization : reader !== data.expectedReader || !authorization))
    )
      return { kind: 'denied' };
    const client = kernelClient(data.locale);
    if (data.realm !== undefined) {
      if (data.expectedReader === undefined) return { kind: 'denied' };
      const { readRealmValue } = await import('./value-explanation-realm');
      return readRealmValue(
        client,
        data,
        authorization ?? undefined,
        loadReader(client, request, env as Partial<import('../../session/client').SessionEnv>),
        request.signal,
      );
    }
    return readValueExplanation(client, data, {
      ...(authorization ? { authorization } : {}),
      ...(data.expectedReader !== undefined && {
        readAnonymousSubject: async (id: string) => {
          const { anonymousPreviewFetch } = await import('../pages/presentation-preview');
          return readAnonymousValueSubject(kernelClient(data.locale, undefined, anonymousPreviewFetch), id);
        },
      }),
      reader: loadReader(client, request, env as Partial<import('../../session/client').SessionEnv>),
    });
  });
