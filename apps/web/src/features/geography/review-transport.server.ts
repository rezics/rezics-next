import { geoPlaceAdopt, geoPlaceBoundaryCandidate, geoPlaceCandidate, isPlatformClosedError } from '@rezics/client';
import { env } from 'cloudflare:workers';
import { kernelClient, type SessionEnv } from '../../kernel/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import type { ReviewRequest, ReviewResult } from './review-transport';

export async function loadGeoReview(data: ReviewRequest, request: Request): Promise<ReviewResult> {
  try {
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.expectedReader)
      return { kind: data.kind, reply: { state: 'denied' } };
    const client = kernelClient(data.locale, authorization);
    const fetch = { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const;
    if (data.kind === 'read') {
      const result = await geoPlaceCandidate(client, data.target, { fetch });
      if (
        result.status === 200 &&
        result.data?.subjectId === data.target.subjectId &&
        result.data.candidateId === data.target.candidateId
      )
        return { kind: 'read', reply: { state: 'ready', data: result.data } };
      const state =
        result.status === 404 ? 'missing' : result.status === 401 || result.status === 403 ? 'denied' : 'unavailable';
      return { kind: 'read', reply: { state } };
    }
    if (data.kind === 'boundary') {
      const result = await geoPlaceBoundaryCandidate(client, data.target, { fetch });
      if (
        result.status === 200 &&
        result.data?.subjectId === data.target.subjectId &&
        result.data.boundaryCandidateId === data.target.boundaryCandidateId
      )
        return { kind: 'boundary', reply: { state: 'ready', data: result.data } };
      const state =
        result.status === 404 ? 'missing' : result.status === 401 || result.status === 403 ? 'denied' : 'unavailable';
      return { kind: 'boundary', reply: { state } };
    }
    const result = await geoPlaceAdopt(client, data.input, {
      fetch,
      headers: { 'idempotency-key': JSON.stringify(data.key) },
    });
    if ((result.status === 200 || result.status === 201) && result.data?.subjectId === data.input.subjectId)
      return { kind: 'adopt', reply: { state: 'ready', data: result.data } };
    if (result.status === 401 || result.status === 403) return { kind: 'adopt', reply: { state: 'denied' } };
    if (result.status === 409) return { kind: 'adopt', reply: { state: 'conflict' } };
    if (result.status === 400 || result.status === 404 || result.status === 422)
      return { kind: 'adopt', reply: { state: 'invalid' } };
    return { kind: 'adopt', reply: { state: 'unavailable' } };
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    return {
      kind: data.kind,
      reply: { state: isPlatformClosedError(error) || status === 403 ? 'denied' : 'unavailable' },
    };
  }
}
