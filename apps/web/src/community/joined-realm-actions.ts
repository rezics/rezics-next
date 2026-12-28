import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { readHomeRealm, type HomeRealm, type HomeRealmRequest } from '../features/pages/home-feed-realms';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import {
  preparedReviewReader,
  sameReviewReader,
  validateReviewReaderExpectation,
  type ReviewReaderExpectation,
  type ReviewReaderProvenance,
} from '../subject/write-review-lifetime';
import { loadRealmMembership } from './realm-page-model';

export type JoinedRealm = Pick<HomeRealm, 'realmId' | 'title' | 'address'>;
export type JoinedRealmResult = { kind: 'ready'; realm: JoinedRealm } | { kind: 'none' | 'pending' | 'unavailable' };
type JoinedRealmRead = { kind: 'mismatch' } | { provenance: ReviewReaderProvenance; result: JoinedRealmResult };

const target = v.union([
  v.strictObject({ realmId: v.pipe(v.string(), v.uuid()) }),
  v.strictObject({ address: v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)) }),
]);

/** A public Realm point read establishes identity only. Membership and participation use the same private request. */
export const readJoinedRealm = createServerFn({ method: 'GET' })
  .validator((input: { expected: ReviewReaderExpectation; query: HomeRealmRequest }) => ({
    expected: validateReviewReaderExpectation(input.expected),
    query: v.parse(target, input.query),
  }))
  .handler(async ({ data }): Promise<JoinedRealmRead> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const provenance = await preparedReviewReader(sessionSubject(request), requestCsrfToken(request));
    if (!authorization || !provenance || !sameReviewReader(data.expected, provenance)) return { kind: 'mismatch' };
    const client = kernelClient();
    const found = await readHomeRealm(client, data.query, authorization, request.signal);
    if (found.status !== 'ready' || request.signal.aborted) return { provenance, result: { kind: 'unavailable' } };
    const { realmId, title, address } = found.realm;
    const auth = {
      headers: { authorization },
      fetch: { signal: request.signal, cache: 'no-store' as const, redirect: 'manual' as const },
    };
    const membership = await loadRealmMembership(client, realmId, auth).catch(() => null);
    const state = membership?.state;
    if (state === 'member') return { provenance, result: { kind: 'ready', realm: { realmId, title, address } } };
    return { provenance, result: { kind: state === 'none' || state === 'pending' ? state : 'unavailable' } };
  });

export async function findJoinedRealm(
  expected: ReviewReaderExpectation,
  query: HomeRealmRequest,
  signal: AbortSignal,
): Promise<JoinedRealmResult> {
  if (signal.aborted) return { kind: 'unavailable' };
  try {
    const answer = await readJoinedRealm({ data: { expected, query }, signal });
    if (signal.aborted || !('provenance' in answer) || !sameReviewReader(expected, answer.provenance))
      return { kind: 'unavailable' };
    return answer.result;
  } catch {
    return { kind: 'unavailable' };
  }
}
