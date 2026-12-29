import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { validFollowInput, writeFollowRecord, type FollowWriteInput, type FollowWriteResult } from './follow-records';
import {
  matchesExpectedReader,
  prepareExpectedReader,
  validExpectedReader,
  type ExpectedReader,
} from '../session/expected-reader';

type RealmFollow = FollowWriteInput & ExpectedReader;

export function validateRealmFollow(input: RealmFollow) {
  if (!validExpectedReader(input) || !validFollowInput(input) || typeof input.following !== 'boolean')
    throw new Error('Invalid Search Realm follow');
  return structuredClone(input);
}

/** Check the reader without refreshing. The writer can renew the session, so check again at dispatch. */
export async function writeRealmFollow({ data }: { data: RealmFollow }): Promise<FollowWriteResult> {
  setResponseHeader('cache-control', 'private, no-store');
  const { env } = await import('cloudflare:workers');
  const { kernelClient } = await import('../kernel/client');
  const request = getRequest();
  const authorization = await prepareExpectedReader(request, env, data);
  if (!authorization) return { ok: false, reason: 'unauthorized' };
  const client = kernelClient(
    undefined,
    undefined,
    (fetcher) =>
      (async (url, init) => {
        if (!matchesExpectedReader(request, data)) throw new Error('Search reader retired');
        return fetcher(url, init);
      }) as typeof fetch,
  );
  return writeFollowRecord(client, request, env, data);
}
