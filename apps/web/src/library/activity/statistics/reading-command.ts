import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { SessionEnv } from '../../../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../../session/expected-reader';
import {
  captureLibraryEntryRestoreCredential,
  originalEntryRestoreCredential,
  isLibraryEntryRestoreCredential,
} from '../../entry-restore-credential';

export type ReadingPreparation = { state: 'ready'; credential: string } | { state: 'retired' | 'unavailable' };
export function readingSender(value: unknown) {
  if (!validExpectedReader(value) || !('credential' in value) || !isLibraryEntryRestoreCredential(value.credential))
    throw new Error('Invalid reading sender');
  return {
    expectedReader: value.expectedReader,
    expectedCredential: value.expectedCredential,
    credential: value.credential,
  };
}

async function preparedRequest(reader: ExpectedReader) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  if (
    request.method !== 'POST' ||
    request.headers.has('authorization') ||
    request.headers.get('x-csrf-token') !== reader.expectedCredential ||
    !(await prepareExpectedReader(request, env as Partial<SessionEnv>, reader))
  )
    return null;
  return request;
}

/** Capture one session bearer for the lifetime of a privately reviewed write and its retries. */
export const preparePrivateReadingCommand = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!validExpectedReader(value)) throw new Error('Invalid reading viewer');
    return { expectedReader: value.expectedReader, expectedCredential: value.expectedCredential };
  })
  .handler(async ({ data }): Promise<ReadingPreparation> => {
    const request = await preparedRequest(data);
    if (!request) return { state: 'retired' };
    const credential = await captureLibraryEntryRestoreCredential(request, env as Partial<SessionEnv>);
    return credential ? { state: 'ready', credential } : { state: 'unavailable' };
  });

export const originalReadingSender = createServerOnlyFn(async (data: ReturnType<typeof readingSender>) => {
  const request = await preparedRequest(data);
  if (!request) return null;
  try {
    const authorization = await originalEntryRestoreCredential(request, env as Partial<SessionEnv>, data.credential);
    return authorization ? { authorization, signal: request.signal } : null;
  } catch (error) {
    if (error instanceof DOMException || error instanceof SyntaxError) return null;
    throw error;
  }
});
