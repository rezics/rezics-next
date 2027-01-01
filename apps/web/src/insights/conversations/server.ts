import { insightReadKey } from '../reader-visit';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { preparedPrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { conversationInput, type ConversationRead } from './contract';
import { readCreatorConversations } from './native';

export const loadCreatorConversations = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(conversationInput, input))
  .handler(async ({ data }): Promise<ConversationRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>, { refresh: !request.headers.has('X-Moderation-Visit') });
    const credential = viewerCredential(request);
    const readerOrigin = await preparedPrivateReaderOrigin(request, credential, insightReadKey(data));
    if (!credential || !readerOrigin) return { readerOrigin: null, result: { kind: 'denied' } };
    if (!hasKernelOrigin()) return { readerOrigin, result: { kind: 'unavailable' } };
    const client = kernelClient(data.locale, credential);
    try {
      // Only the prepared reader can supply the author of this page.
      const result = await readWithin(
        (signal) => readCreatorConversations(client, readerOrigin.subject, data, signal),
        request.signal,
        10_000,
      );
      return { readerOrigin, result };
    } catch {
      request.signal.throwIfAborted();
      return { readerOrigin, result: { kind: 'unavailable' } };
    }
  });
