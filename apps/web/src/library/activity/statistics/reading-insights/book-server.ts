import { readingReportReader, ReadingReportError, type ReadingReportPage } from '@rezics/client/reading-report';
import { isReadingReportQuery } from '@rezics/operations/reading-report';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../../kernel/client';
import type { SessionEnv } from '../../../../session/client';
import { readSubjectSlotSession } from '../../../subject-slot';

type Result = { kind: 'ready'; page: ReadingReportPage } | { kind: ReadingReportError['reason'] };

export const readBookPage = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('viewer' in input) ||
      typeof input.viewer !== 'string' ||
      !input.viewer ||
      input.viewer.length > 128 ||
      !('query' in input) ||
      !isReadingReportQuery(input.query)
    )
      throw new Error('Invalid reading report');
    return { viewer: input.viewer, query: input.query };
  })
  .handler(async ({ data }): Promise<Result> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const identity = await readSubjectSlotSession(request, env as Partial<SessionEnv>);
    if (identity.state !== 'signed-in' || identity.subject !== data.viewer) return { kind: 'denied' };
    try {
      const read = readingReportReader(kernelClient(), identity.authorization);
      return { kind: 'ready', page: await read(data.query, request.signal) };
    } catch (error) {
      return { kind: error instanceof ReadingReportError ? error.reason : 'unavailable' };
    }
  });
