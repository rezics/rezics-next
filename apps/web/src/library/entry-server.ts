import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { isLocale } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { loadLibraryEntryVisit } from './entry-read';

const subjectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$(?![\s\S])/;

export const readLibraryEntryVisit = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('subjectId' in input) ||
      typeof input.subjectId !== 'string' ||
      !subjectIdPattern.test(input.subjectId) ||
      !('locale' in input) ||
      !isLocale(input.locale)
    )
      throw notFound();
    return { subjectId: input.subjectId, locale: input.locale };
  })
  .handler(({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadLibraryEntryVisit(
      kernelClient(data.locale),
      getRequest(),
      env as Partial<SessionEnv>,
      data.subjectId,
      data.locale,
    );
  });
