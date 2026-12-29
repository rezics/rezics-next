import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readWithin } from '../management/read-deadline';
import { routedId } from '../reference';
import type { Request, Response } from './contract';
import { telegramCode } from '../../session/telegram-callback.server';

const id = v.custom<string>(routedId);
const key = v.pipe(v.string(), v.uuid());
const schema = v.strictObject({
  viewer: id,
  request: v.variant('op', [
    v.strictObject({ op: v.literal('list') }),
    v.strictObject({ op: v.literal('page'), linkId: id, before: v.exactOptional(id) }),
    v.strictObject({ op: v.literal('link'), key, state: v.pipe(v.string(), v.maxLength(128)) }),
    v.strictObject({ op: v.literal('unlink'), key, linkId: id }),
    v.strictObject({ op: v.literal('claim'), key, linkId: id, postId: id, threadId: id, revisionId: id }),
  ]),
});

export const externalIdentities = createServerFn({ method: 'POST' })
  .validator((input: { viewer: string; request: Request }) => v.parse(schema, input))
  .handler(async ({ data }): Promise<Response> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const viewer = sessionSubject(request);
    const authorization = viewerCredential(request);
    if (!viewer || viewer !== data.viewer || !authorization) return { kind: 'failed' };
    const input = data.request;
    return readWithin(
      async (signal): Promise<Response> => {
        const identities = kernelClient().accounts({ accountId: viewer })['external-identities'];
        const options = { headers: { authorization }, fetch: { cache: 'no-store' as const, signal } };
        const command = (key: string) => ({
          ...options,
          headers: { authorization, 'idempotency-key': JSON.stringify(key) },
        });
        switch (input.op) {
          case 'list': {
            const { data: status } = await identities.get(options);
            if (!status || (status.telegram && !routedId(status.telegram.linkId))) return { kind: 'failed' };
            return { kind: 'status', telegram: status.telegram, authorizeUrl: status.authorizeUrl };
          }
          case 'link': {
            const proof = telegramCode(request, input.state);
            if (!proof) return { kind: 'failed' };
            setResponseHeader('set-cookie', proof.clear);
            const result = await identities.telegram.post({ state: input.state, code: proof.code }, command(input.key));
            return result.data?.linked === true ? { kind: 'changed' } : { kind: 'failed' };
          }
          case 'unlink': {
            const result = await identities({ linkId: input.linkId }).delete(undefined, command(input.key));
            return result.data?.linked === false ? { kind: 'changed' } : { kind: 'failed' };
          }
          case 'page': {
            const { data: page } = await identities({ linkId: input.linkId }).contributions.get({
              ...options,
              query: input.before ? { before: input.before } : {},
            });
            if (
              !page ||
              page.items.length > 5 ||
              (page.next !== null && !routedId(page.next)) ||
              page.items.some(
                (item) => !routedId(item.postId) || !routedId(item.revisionId) || !routedId(item.threadId),
              )
            )
              return { kind: 'failed' };
            return { kind: 'posts', items: page.items, next: page.next };
          }
          case 'claim': {
            const { data: result } = await identities({ linkId: input.linkId })
              .contributions({ postId: input.postId })
              .claim.post({ threadId: input.threadId, revisionId: input.revisionId }, command(input.key));
            return result?.postId === input.postId && result.threadId === input.threadId
              ? { kind: 'changed' }
              : { kind: 'failed' };
          }
        }
      },
      request.signal,
      15_000,
    );
  });
