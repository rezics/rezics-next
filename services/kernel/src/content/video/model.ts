import type {
  VideoAction,
  VideoDraft,
  VideoGalleryPurpose,
  VideoPlan,
  VideoPublication,
  VideoSubmissionState,
  VideoReviewState,
  VideoTrackCount,
  VideoTrack,
  VideoPart,
  VideoTarget,
} from '@rezics/definitions/video';
import type { KeyRing } from '../../tokens/seal.ts';
import type { VideoAuthorityDependencies, VideoAuthorityAction } from './authority.ts';
import type { VideoStorage } from './storage/index.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { routeOf } from '../../route/route.ts';

export type VideoDependencies = VideoAuthorityDependencies & {
  tokens: KeyRing;
  fileStore?: import('../files/objects.ts').FileStore | undefined;
  /** A request-local filter for offers. Object requests still need the host's own territory check. */
  territoryHint?: string | null;
  storage: Pick<VideoStorage, 'head'> | undefined;
};
export type RequestContext = { deadline: number; idempotencyKey?: string };
export type Grants = ReadonlySet<VideoAuthorityAction>;
export type Submission = {
  id: string;
  route: number;
  owner_id: string | null;
  contributor_principal: string | null;
  gallery_holder_type: string | null;
  gallery_purpose: VideoGalleryPurpose | null;
  subject_id: string | null;
  timeline_id: string;
  draft: VideoDraft;
  revision: number;
  state: VideoSubmissionState;
  review: VideoReviewState;
  suspended: boolean;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  reason: string | null;
  appeal: string | null;
  appealed: boolean;
  failure: string | null;
  plan: VideoPlan | null;
  counts: VideoTrackCount[] | null;
  digest: string | null;
  reserved_parts: number;
  confirmed_parts: number;
  verified_parts: number;
  reserved_bytes: string;
  confirmed_bytes: string;
  created_at: Date;
  updated_at: Date;
  expires_at: Date | null;
  deleted_at?: Date | null;
};
export type Policy = { work_suspended: boolean; work_revision: number };
export type Release = {
  id: string;
  revision: number;
  subject_id: string;
  package_id: string;
  timeline_id: string;
  context_id: string;
  realm_id: string | null;
  audience: VideoPublication['audience'];
  featured: boolean;
  starts_at: Date;
  ends_at: Date | null;
  withdrawn_at: Date | null;
};
export type Part = {
  track_id: number;
  part_index: number;
  name: string;
  byte_count: number;
  sha256: string;
  etag: string | null;
};
export function partValue(row: Part): VideoPart {
  return { trackId: row.track_id, index: row.part_index, byteCount: row.byte_count, sha256: row.sha256 };
}
export type Selection = {
  submission: Submission;
  publication: Release;
  target: VideoTarget;
};

export function missing(): never {
  throw new ProblemError('not_found');
}
export function invalid(detail?: string): never {
  throw new ProblemError('invalid_request', detail ? { detail } : {});
}
export function conflict(detail?: string): never {
  throw new ProblemError('conflict', detail ? { detail } : {});
}
export function stale(): never {
  throw new ProblemError('precondition_failed');
}
export function denied(): never {
  throw new ProblemError('forbidden');
}
export function unavailable(): never {
  throw new ProblemError('dependency_unavailable');
}
export function route(id: string) {
  return routeOf(id) ?? invalid();
}
export function trackOf(s: Submission, id: number): VideoTrack {
  return s.plan?.tracks.find((t) => t.id === id) ?? invalid('Unknown video track');
}
export const MEDIA = new Set<VideoTrack['kind']>(['video', 'audio', 'muxed']);
export const CONTRIBUTOR: VideoAction[] = ['create', 'edit', 'start', 'upload', 'seal', 'cancel', 'appeal', 'trash'];
export const MAX_RELEASES = 64;
export const DAY = 86_400_000;
