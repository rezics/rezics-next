import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import {
  searchSubjectAbout,
  AboutSearchError,
  type AboutSearchInput,
  type AboutSearchPage,
} from '@rezics/client/about-search';
import { exchange, MusicError } from '@rezics/client/music';
import type { MusicRequest, MusicResponse } from '@rezics/operations/music';
import { kernelClient, type SessionEnv } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';

type Call = {
  reader: ExpectedReader;
  operation: keyof MusicRequest;
  input: MusicRequest[keyof MusicRequest];
  key?: string;
};
type Reply<T> = { ok: true; value: T } | { ok: false; status: number };

async function execute<T>(
  reader: ExpectedReader | null,
  request: (client: ReturnType<typeof kernelClient>) => Promise<T>,
): Promise<Reply<T>> {
  setResponseHeader('cache-control', 'private, no-store');
  try {
    const { env } = await import('cloudflare:workers');
    const token = reader && (await prepareExpectedReader(getRequest(), env as Partial<SessionEnv>, reader));
    if (reader && !token) return { ok: false, status: 401 };
    return { ok: true, value: await request(kernelClient(undefined, token || undefined)) };
  } catch (error) {
    return {
      ok: false,
      status: isPlatformClosedError(error)
        ? 403
        : error instanceof MusicError || error instanceof AboutSearchError
          ? error.status
          : 503,
    };
  }
}

// The native validators own each closed payload. Never dispatch a caller-specified route or arbitrary header.
export const musicOperation = createServerFn({ method: 'POST', strict: false })
  .validator((data: Call) => {
    if (
      !validExpectedReader(data?.reader) ||
      !['create', 'upload', 'submit', 'list', 'review', 'withdraw', 'resolve', 'read'].includes(data.operation) ||
      (data.key !== undefined && (typeof data.key !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(data.key))) ||
      !data.input ||
      typeof data.input !== 'object' ||
      JSON.stringify(data.input).length > 540000
    )
      throw new Error('Invalid music operation');
    return data;
  })
  .handler(async ({ data }): Promise<Reply<MusicResponse[keyof MusicResponse]>> =>
    execute(data.reader, (client) => exchange(client, data.operation, data.input, data.key)),
  );

export const aboutPage = createServerFn({ method: 'POST', strict: false })
  .validator((data: { reader: ExpectedReader | null; input: AboutSearchInput }) => {
    if (
      (data?.reader !== null && !validExpectedReader(data?.reader)) ||
      !data.input ||
      typeof data.input !== 'object' ||
      JSON.stringify(data.input).length > 65536
    )
      throw new Error('Invalid About search');
    return data;
  })
  .handler(async ({ data }): Promise<Reply<AboutSearchPage>> =>
    execute(data.reader, (client) => searchSubjectAbout(client, data.input)),
  );
