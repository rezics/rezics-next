import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../paraglide/runtime.js';
import { sessionCsrfToken } from '../../session/query';
import { geoSearch } from './model';
import type { GeoReviewAdoption, GeoReviewPort } from './review-model';

type ReviewTarget = { subjectId: string; candidateId: string };
export type ReviewRequest = { expectedReader: string; locale: string } & (
  | { kind: 'read'; target: ReviewTarget }
  | { kind: 'boundary'; target: { subjectId: string; boundaryCandidateId: string } }
  | { kind: 'adopt'; input: GeoReviewAdoption; key: string }
);
export type ReviewResult =
  | { kind: 'read'; reply: Awaited<ReturnType<GeoReviewPort['read']>> }
  | { kind: 'boundary'; reply: Awaited<ReturnType<GeoReviewPort['readBoundary']>> }
  | { kind: 'adopt'; reply: Awaited<ReturnType<GeoReviewPort['adopt']>> };

function id(value: unknown): boolean {
  return Boolean(geoSearch({ subject: value }).subject);
}

function claim(value: unknown): boolean {
  return typeof value === 'string' && /^Q[1-9]\d{0,15}\$[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(value);
}

function reviewRequest(request: ReviewRequest): ReviewRequest {
  if (
    !request ||
    typeof request.expectedReader !== 'string' ||
    !request.expectedReader ||
    request.expectedReader.length > 256 ||
    !isLocale(request.locale)
  )
    throw new Error('Invalid geographic review reader');
  if (request.kind === 'read' && id(request.target?.subjectId) && id(request.target?.candidateId)) return request;
  if (request.kind === 'boundary' && id(request.target?.subjectId) && id(request.target?.boundaryCandidateId))
    return request;
  if (request.kind === 'adopt') {
    const value = request.input;
    if (
      id(request.key) &&
      id(value?.subjectId) &&
      id(value?.candidateId) &&
      (value.expectedVersionId === null || id(value.expectedVersionId)) &&
      (value.previousSourceSubjectId === undefined || id(value.previousSourceSubjectId)) &&
      Array.isArray(value.parents) &&
      value.parents.length <= 12 &&
      value.parents.every((parent) => id(parent?.subjectId) && claim(parent?.claimId)) &&
      (value.geometry === null ||
        (typeof value.geometry === 'object' &&
          value.geometry &&
          'claimId' in value.geometry &&
          claim(value.geometry.claimId)) ||
        (typeof value.geometry === 'object' &&
          value.geometry &&
          'boundaryCandidateId' in value.geometry &&
          id(value.geometry.boundaryCandidateId)))
    )
      return request;
  }
  throw new Error('Invalid geographic review input');
}

const requestGeoReview = createServerFn({ method: 'POST' })
  .validator(reviewRequest)
  .handler(async ({ data }): Promise<ReviewResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const { loadGeoReview } = await import('./review-transport.server');
    return loadGeoReview(data, getRequest());
  });

export function createGeoReviewPort(reader: { subject: string; isCurrent(): boolean }, locale: string): GeoReviewPort {
  const base = { locale, expectedReader: reader.subject };
  async function send(data: ReviewRequest, signal: AbortSignal): Promise<ReviewResult> {
    const token = sessionCsrfToken();
    if (!token || signal.aborted || !reader.isCurrent()) return { kind: data.kind, reply: { state: 'denied' } };
    try {
      const result = await requestGeoReview({ data, signal, headers: { 'X-CSRF-Token': token } });
      return reader.isCurrent() ? result : { kind: data.kind, reply: { state: 'denied' } };
    } catch {
      return { kind: data.kind, reply: { state: 'unavailable' } };
    }
  }
  return {
    async read(target, signal) {
      const result = await send({ ...base, kind: 'read', target }, signal);
      return result.kind === 'read' ? result.reply : { state: 'unavailable' };
    },
    async readBoundary(target, signal) {
      const result = await send({ ...base, kind: 'boundary', target }, signal);
      return result.kind === 'boundary' ? result.reply : { state: 'unavailable' };
    },
    async adopt(input, key, signal) {
      const result = await send({ ...base, kind: 'adopt', input, key }, signal);
      return result.kind === 'adopt' ? result.reply : { state: 'unavailable' };
    },
  };
}
