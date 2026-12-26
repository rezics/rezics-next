import { siteLink } from '../../threads/post-link';
import type { GeoPlaceBoundaryCandidate, GeoPlaceBoundaryCandidateRef } from '@rezics/geo-contract';

export type GeoReviewTarget = { subjectId: string; candidateId: string };
export type GeoReviewSearch = { subject?: string; candidate?: string };

export type GeoReviewCandidate = GeoReviewTarget & {
  currentVersionId: string | null;
  snapshot: {
    source: { external_id: string; record_revision: string };
    citation: string;
    names: readonly { value: string; language: string; kind: 'primary' | 'alias' }[];
    address?: { lines: readonly { value: string; language: string }[]; postalCode?: string };
    parents: readonly { externalId: string; claimId: string }[];
    points: readonly {
      coordinates: readonly [longitude: number, latitude: number];
      accuracyMeters: number | null;
      claimId: string;
    }[];
  };
};

export type GeoReviewAdoption = GeoReviewTarget & {
  expectedVersionId: string | null;
  previousSourceSubjectId?: string;
  parents: { subjectId: string; claimId: string }[];
  geometry: { claimId: string } | { boundaryCandidateId: string } | null;
};

export type GeoReviewReceipt = { subjectId: string; versionId: string };
type GeoReviewRead<T> = { state: 'ready'; data: T } | { state: 'missing' | 'denied' | 'unavailable' };
type GeoReviewWrite =
  | { state: 'ready'; data: GeoReviewReceipt }
  | { state: 'denied' | 'conflict' | 'invalid' | 'unavailable' };

export type GeoReviewPort = {
  read(target: GeoReviewTarget, signal: AbortSignal): Promise<GeoReviewRead<GeoReviewCandidate>>;
  readBoundary(
    target: GeoPlaceBoundaryCandidateRef,
    signal: AbortSignal,
  ): Promise<GeoReviewRead<GeoPlaceBoundaryCandidate>>;
  adopt(input: GeoReviewAdoption, idempotencyKey: string, signal: AbortSignal): Promise<GeoReviewWrite>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
export function geoReviewId(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 80) return;
  const id = value.trim().toLowerCase();
  return uuid.test(id) ? id : undefined;
}

export function geoReviewSearch(raw: Record<string, unknown>): GeoReviewSearch {
  const subject = geoReviewId(raw.subject);
  const candidate = geoReviewId(raw.candidate);
  return { ...(subject ? { subject } : {}), ...(candidate ? { candidate } : {}) };
}

// The proposal service returns a paired receipt. A pasted pair can never override a place already selected.
export function proposalTarget(text: string, origin: string, place?: string, boundary = false) {
  if (text.length > 4096) return;
  const candidate = geoReviewId(text);
  if (candidate) return place ? { subject: place, candidate } : undefined;
  let subject: string | undefined;
  let reference: string | undefined;
  if (text.trim().startsWith('{')) {
    try {
      const receipt: unknown = JSON.parse(text);
      if (!receipt || typeof receipt !== 'object' || !('subjectId' in receipt)) return;
      subject = geoReviewId(receipt.subjectId);
      reference = boundary
        ? 'boundaryCandidateId' in receipt
          ? geoReviewId(receipt.boundaryCandidateId)
          : undefined
        : 'candidateId' in receipt
          ? geoReviewId(receipt.candidateId)
          : undefined;
    } catch {
      return;
    }
  } else if (!boundary) {
    const link = siteLink(text, origin);
    if (
      link?.parts.join('/') !== 'geography/review' ||
      link.search.getAll('subject').length !== 1 ||
      link.search.getAll('candidate').length !== 1
    )
      return;
    subject = geoReviewId(link.search.get('subject'));
    reference = geoReviewId(link.search.get('candidate'));
  }
  return subject && reference && (!place || place === subject) ? { subject, candidate: reference } : undefined;
}

/** Freeze the exact reviewed operands before allocating the command key. */
export function reviewAdoption(
  candidate: GeoReviewCandidate,
  form: FormData,
  boundary?: GeoPlaceBoundaryCandidate,
): GeoReviewAdoption | undefined {
  const { snapshot, subjectId, candidateId, currentVersionId } = candidate;
  const choice = form.get('geometry');
  let geometry: GeoReviewAdoption['geometry'];
  if (choice === 'none') geometry = null;
  else if (choice === 'boundary' && boundary?.subjectId === subjectId) {
    geometry = { boundaryCandidateId: boundary.boundaryCandidateId };
  } else if (typeof choice === 'string' && snapshot.points.some((point) => point.claimId === choice)) {
    geometry = { claimId: choice };
  } else {
    return;
  }
  const previous = form.get('previous-source');
  const previousSourceSubjectId = geoReviewId(previous);
  const parents: GeoReviewAdoption['parents'] = [];
  for (const parent of snapshot.parents) {
    const written = form.get(parent.claimId);
    if (written === '') continue;
    const parentId = geoReviewId(written);
    if (!parentId || parentId === subjectId || parents.some((item) => item.subjectId === parentId)) {
      return;
    }
    parents.push({ subjectId: parentId, claimId: parent.claimId });
  }
  if (previous !== '' && (!previousSourceSubjectId || previousSourceSubjectId === subjectId)) {
    return;
  }
  return {
    subjectId,
    candidateId,
    expectedVersionId: currentVersionId,
    ...(previousSourceSubjectId ? { previousSourceSubjectId } : {}),
    parents,
    geometry,
  };
}
