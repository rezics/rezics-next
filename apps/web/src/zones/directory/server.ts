import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { capturePageRead, pageReadError, PageReadError } from '../../features/pages/page-read-failure';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { getLocale } from '../../paraglide/runtime.js';
import { validZoneCursor } from '../visit';

export const loadZoneDirectory = createServerFn({ method: 'GET' })
  .validator((cursor: unknown) => (validZoneCursor(cursor) && cursor.length <= 4096 ? cursor : undefined))
  .handler(({ data: cursor }) =>
    capturePageRead(async () => {
      setResponseHeader('cache-control', 'private, no-store');
      const locale = getLocale();
      const signal = getRequest().signal;
      const client = kernelClient(locale);
      const result = await readWithin(
        (signal) => client.zones.directory.get({ query: cursor ? { cursor } : {}, fetch: { signal } }),
        signal,
        5_000,
      ).catch((error: unknown) => {
        signal.throwIfAborted();
        if (error instanceof DOMException && error.name === 'TimeoutError')
          throw new PageReadError('deadline_exceeded', 503);
        throw error;
      });
      if (result.status !== 200 || !result.data) {
        throw pageReadError(result.error?.value, result.status, result.headers);
      }
      return { kind: 'ready' as const, page: result.data, locale };
    }),
  );
