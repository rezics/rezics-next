import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { changeReadingDay, ReadingDayError, readingDayReader, type ReadingDayPage } from '@rezics/client/reading-days';
import { isReadingDayQuery, isReadingDayChange } from '@rezics/operations/reading-day';
import { kernelClient } from '../../../../kernel/client';
import type { SessionEnv } from '../../../../session/client';
import { readSubjectSlotSession } from '../../../subject-slot';
import { originalReadingSender, readingSender } from '../reading-command';

type Result = { kind: 'ready'; page: ReadingDayPage } | { kind: ReadingDayError['reason'] };
export const readDayPage = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('viewer' in input) ||
      typeof input.viewer !== 'string' ||
      !input.viewer ||
      input.viewer.length > 128 ||
      !('query' in input) ||
      !isReadingDayQuery(input.query)
    )
      throw new Error('Invalid reading day request');
    return { viewer: input.viewer, query: input.query };
  })
  .handler(async ({ data }): Promise<Result> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const viewer = await readSubjectSlotSession(request, env as Partial<SessionEnv>);
    if (viewer.state === 'unavailable') return { kind: 'unavailable' };
    if (viewer.state !== 'signed-in' || viewer.subject !== data.viewer) return { kind: 'denied' };
    try {
      const read = readingDayReader(kernelClient(), viewer.authorization);
      return { kind: 'ready', page: await read(data.query, request.signal) };
    } catch (error) {
      return { kind: error instanceof ReadingDayError ? error.reason : 'unavailable' };
    }
  });

export const writePrivateReadingDay = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const sender = readingSender(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('change' in input) ||
      !isReadingDayChange(input.change) ||
      !('key' in input) ||
      typeof input.key !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.key)
    )
      throw new Error('Invalid reading day change');
    return { ...sender, change: input.change, key: input.key };
  })
  .handler(async ({ data }) => {
    const sender = await originalReadingSender(data);
    if (!sender) return 'denied' as const;
    const result = await changeReadingDay(kernelClient(), data.change, data.key, sender.signal, sender.authorization);
    if (result.kind === 'applied' || result.kind === 'denied' || result.kind === 'uncertain') return result.kind;
    return 'changed' as const;
  });
