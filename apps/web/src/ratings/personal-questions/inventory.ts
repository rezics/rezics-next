import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { acceptLanguage, requestLocale } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import { createOwnVoteClient } from '../own-votes/transport';
import { resolveInventory, validSelection, type Inventory, type Selection } from './native';

function validate(request: ExpectedReader & { selection: Selection }) {
  if (validExpectedReader(request) && validSelection(request.selection)) return request;
  throw new Error('Invalid personal question selection');
}

export const readPersonalInventory = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<Inventory> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const settings = env as Partial<SessionEnv> & { KERNEL_ORIGIN?: string };
    const request = getRequest();
    try {
      const authorization = await prepareExpectedReader(request, settings, data);
      if (!authorization) return { kind: 'denied' };
      if (!settings.KERNEL_ORIGIN) return { kind: 'unavailable' };
      return await resolveInventory(
        createOwnVoteClient(settings.KERNEL_ORIGIN, authorization),
        data.expectedReader,
        data.selection,
        request.signal,
        acceptLanguage(requestLocale(request) ?? 'en'),
      );
    } catch {
      request.signal.throwIfAborted();
      return { kind: 'unavailable' };
    }
  });
