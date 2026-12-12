import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { isPublicationScopeId } from './publication-scope';

type Input = { threadId: string; viewerId: string | null };
type Tail = { cursor: string | null };

function disclosedTail(value: unknown): Tail | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = Object.entries(value);
  if (fields.length !== 1 || fields[0]?.[0] !== 'cursor') return null;
  const cursor: unknown = fields[0][1];
  if (cursor === null) return { cursor: null };
  if (typeof cursor !== 'string' || cursor.length > 4096 || !/^[!-~]+$/u.test(cursor)) return null;
  return { cursor };
}

export const locateThreadTail = createServerFn({ method: 'GET' })
  .validator((input: Input) => {
    if (
      !isPublicationScopeId(input?.threadId) ||
      (input.viewerId !== null &&
        (typeof input.viewerId !== 'string' || !input.viewerId.trim() || input.viewerId.length > 256))
    )
      throw new Error('Invalid discussion locator request');
    return { threadId: input.threadId, viewerId: input.viewerId };
  })
  .handler(async ({ data }): Promise<Tail | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      return await readWithin(
        async (signal) => {
          await prepareSession(request, env as Partial<SessionEnv>);
          const credential = viewerCredential(request);
          if ((sessionSubject(request) ?? null) !== data.viewerId) return null;
          if (data.viewerId === null ? credential !== null : !credential) return null;
          signal.throwIfAborted();
          const client = kernelClient(undefined, credential ?? undefined);
          const result = await client.threads({ id: data.threadId })['reply-tail'].get({
            fetch: { cache: 'no-store', redirect: 'manual', signal },
          });
          return result.status === 200 && !result.error ? disclosedTail(result.data) : null;
        },
        request.signal,
        3_000,
      );
    } catch {
      return null;
    }
  });
