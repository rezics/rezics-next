import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../../kernel/client';
import { operationIsAdmitted } from '../../kernel/exposure';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readFollowedRealm } from './mixed-reader';
import { inventory, listRequest, type NamedResult } from './named-lists';

export const accessNamedLists = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(listRequest, value))
  .handler(async ({ data }): Promise<NamedResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { reader, locale, operation } = data;
    if ((requestLocale(request) ?? 'en') !== locale || (await prepareSession(request, env as Partial<SessionEnv>)))
      return { kind: 'denied' };
    const credential = viewerCredential(request);
    if (!credential || sessionSubject(request) !== reader) return { kind: 'denied' };
    const { readAdmittedResult } = await import('../../kernel/exposure');
    const { state, admitted: allowed } = await readAdmittedResult(credential);
    if (state === 'unavailable') return { kind: 'unavailable' };
    if (!operationIsAdmitted('follow.list', allowed) || !operationIsAdmitted('follow.get', allowed))
      return { kind: 'denied' };
    const client = kernelClient(locale, credential);
    const endpoint = client.me['discussion-lists'];
    const fetch = { cache: 'no-store', redirect: 'manual', signal: request.signal } as const;
    const followed = (id: string) =>
      readWithin((signal) => readFollowedRealm(client, reader, id, signal), request.signal, 5000);
    let submitted = false;
    try {
      if (operation.kind === 'write') {
        const { key, ...body } = operation.intent;
        // A removed or unfollowed source must never prevent deletion of a private list.
        if (body.list) {
          const current = await Promise.all(body.list.realmIds.map((id) => followed(id).catch(() => null)));
          // Return only positions within the reader's own submitted selection, never a withheld identity.
          const withdrawn = current.flatMap((source, index) => (source ? [] : [index]));
          if (withdrawn.length) return { kind: 'unavailable', withdrawn };
        } else if (!body.expectedVersion) return { kind: 'unavailable' };
        request.signal.throwIfAborted();
        submitted = true;
        const result = await endpoint.put(body, {
          headers: { authorization: credential, 'idempotency-key': JSON.stringify(key) },
          fetch,
        });
        if (result.status === 204 && !result.error) return { kind: 'confirmed' };
        if (result.status === 409) return { kind: 'conflict' };
        if ([401, 403].includes(result.status)) return { kind: 'denied' };
        if (result.status === 404 && body.list)
          return { kind: 'unavailable', withdrawn: body.list.realmIds.map((_, index) => index) };
        return { kind: result.status >= 400 && result.status < 500 ? 'unavailable' : 'uncertain' };
      }

      const query = operation.kind === 'open' ? { slot: String(operation.slot) } : {};
      const result = await endpoint.get({ query, fetch });
      if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
      const page = v.safeParse(inventory, result.data);
      if (result.status !== 200 || result.error || !page.success) return { kind: 'unavailable' };
      const { items, selected } = page.output;
      if (operation.kind === 'all') return selected ? { kind: 'unavailable' } : { kind: 'ready', value: page.output };
      if (
        !selected ||
        selected.slot !== operation.slot ||
        selected.version !== operation.version ||
        !items.some((item) => item.slot === selected.slot && item.version === selected.version)
      )
        return { kind: 'conflict' };

      // Keep the positions of unavailable sources, without forwarding any prior label or identity.
      const sources = await Promise.all(
        selected.sources.map(async (source) => {
          if (source.state === 'unavailable') return source;
          const current = await followed(source.id).catch(() => null);
          request.signal.throwIfAborted();
          return current?.title === source.title ? source : ({ state: 'unavailable' } as const);
        }),
      );
      const ids = sources.flatMap((source) => (source.state === 'available' ? [source.id] : []));
      if (new Set(ids).size !== ids.length) return { kind: 'unavailable' };
      return { kind: 'ready', value: { items, selected: { ...selected, sources } } };
    } catch {
      return { kind: submitted ? 'uncertain' : 'unavailable' };
    }
  });
