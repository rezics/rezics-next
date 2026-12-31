import type { VideoReference } from '@rezics/document/snapshot';
export type { VideoReference } from '@rezics/document/snapshot';
import { canonicalLanguageKey } from './language.ts';
export { videoDestinations, videoProvider, videoProviderKey, type VideoProvider } from './video-provider.ts';
export { VideoCaptionError, videoCaptionEnd, VIDEO_MAX_CAPTION_BYTES } from './video-captions.ts';

// A host can narrow its offers with this hint. It never establishes authority
// to stream bytes, which the media host rechecks from its own request context.
export const VIDEO_TERRITORY_HINT = 'x-rezics-video-country';

export function videoTerritoryMatches(territories: readonly string[], country: unknown) {
  return (
    territories.length === 0 ||
    (typeof country === 'string' && country !== 'XX' && /^[A-Z]{2}$/.test(country) && territories.includes(country))
  );
}

/** Accept ISO 639-2 container tags without dropping script or region distinctions in a clearance. */
export function videoLanguageKey(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 35 || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(value))
    return null;
  return canonicalLanguageKey(value);
}

export type VideoOccurrence = { subjectId: string; statementId: string };
export type VideoGalleryPurpose = 'trailer' | 'gameplay';
/** A display purpose is a hint until the server verifies the exact released occurrence. */
export function videoGalleryPurpose(
  holderType: string | undefined,
  role: string | undefined,
): VideoGalleryPurpose | null {
  if (holderType !== 'schema:VideoGame' && holderType !== 'wd:Q689445') return null;
  switch (role) {
    case 'trailer':
    case 'teaser':
    case 'promo':
      return 'trailer';
    case 'gameplay':
    case 'demo':
    case 'showcase':
      return 'gameplay';
    default:
      return null;
  }
}
export type VideoGalleryEligibility =
  | { eligible: false }
  | {
      eligible: true;
      purpose: VideoGalleryPurpose;
      limitBytes: number;
      availableBytes: number;
      maxFileBytes: number;
      availableFiles: number;
    };
export type VideoPostOccurrence = { threadId: string; postId: string; revisionId: string; nodeId: string };
export type VideoPostAppearance = {
  post: VideoPostOccurrence;
  reference: VideoReference;
  title: string | null;
  createdAt: string;
  documentKind: 'opening' | 'reply';
};
export type VideoTarget = {
  reference: VideoReference;
  context: string;
  realmId?: string;
  occurrence?: VideoOccurrence;
  post?: VideoPostOccurrence;
  use: 'watch' | 'embed';
};

export type VideoTrack = {
  id: number;
  kind: 'video' | 'audio' | 'muxed' | 'subtitle' | 'poster' | 'preview' | 'master';
  language?: string;
  label?: string;
  width?: number;
  height?: number;
  captions?: boolean;
  intervalMs?: number;
};
export type VideoChapter = { startMs: number; title: string };
export type VideoPlan = { durationMs: number; tracks: VideoTrack[]; chapters?: VideoChapter[] };
export type VideoTrackCount = { trackId: number; count: number };
export type VideoPart = { trackId: number; index: number; byteCount: number; sha256: string };
export type VideoObjectPart = VideoPart & { kind: VideoTrack['kind'] };
export const VIDEO_MAX_PART_BYTES = 16 * 1024 * 1024;
export const VIDEO_MAX_TRACKS = 64;
export const VIDEO_SUMMARY_BATCH = 8;
export const VIDEO_MAX_PARTS = 32_768;
export const VIDEO_MAX_DURATION_MS = 6 * 60 * 60 * 1000;
export const VIDEO_MAX_BYTES = 64 * 1024 * 1024 * 1024;

export function videoPartName(part: Pick<VideoObjectPart, 'kind' | 'trackId' | 'index'>): string {
  const extension =
    part.kind === 'subtitle'
      ? 'vtt'
      : part.kind === 'poster' || part.kind === 'preview'
        ? 'jpg'
        : part.kind === 'master'
          ? 'bin'
          : 'm4s';
  return 't' + part.trackId + '-' + part.index + '.' + extension;
}

export type VideoRights = {
  evidence: string;
  credit?: string;
  territories: string[];
  languages: string[];
  allowEmbed: boolean;
  retainMaster: boolean;
  startsAt?: string;
  endsAt?: string;
};

export type VideoPublicationScope = {
  context: string;
  realmId?: string;
  audience: 'public' | 'members';
};
export type VideoPublication = VideoPublicationScope & {
  id: string;
  revision: number;
  packageRevisionId: string;
  timelineId: string;
  subjectId: string;
  state: 'scheduled' | 'active' | 'withdrawn' | 'expired';
  featured: boolean;
  startsAt: string;
  endsAt?: string;
};

export type VideoSummary = {
  publicationId: string;
  revision: number;
  subjectId: string;
  timelineId: string;
  packageRevisionId: string;
  durationMs: number;
  posterUrl?: string;
};
export type VideoPreview = { baseUrl: string; trackId: number; intervalMs: number; count: number };

export function videoPreviewName(sheet: Omit<VideoPreview, 'baseUrl'>, ms: number) {
  const index = Math.min(sheet.count, 1 + Math.floor(Math.max(0, ms) / sheet.intervalMs));
  return videoPartName({ kind: 'preview', trackId: sheet.trackId, index });
}

export type VideoSource = VideoSummary & {
  /** Full watch selections can expose their chapter index before playback. */
  chapters?: VideoChapter[];
  chapterPreview?: VideoPreview;
  featured: boolean;
  tracks: VideoTrack[];
  label: string;
};

export type VideoPlayback = {
  subjectId: string;
  timelineId: string;
  packageRevisionId: string;
  durationMs: number;
  manifestUrl: string;
  chapters?: VideoChapter[];
  credit?: string;
  tracks: VideoTrack[];
  expiresAt: string;
  posterUrl?: string;
  subtitles: { url: string; language: string; label: string; captions: boolean }[];
  previews: VideoPreview[];
};
export type VideoWatchSource = {
  statementId: string;
  url: string;
  preferred?: boolean;
  official?: boolean;
  edition?: string;
  timelineId?: string;
  audio?: string[];
  subtitles?: string[];
};
export type VideoResolution = {
  sources: VideoSource[];
  watch: VideoWatchSource[];
  nextCursor: string | null;
  blocked: boolean;
};
export type VideoSubmissionState = 'draft' | 'uploading' | 'verifying' | 'failed' | 'ready' | 'erased';
export type VideoReviewState = 'pending' | 'approved' | 'rejected' | 'appealed';
export type VideoAction =
  | 'create'
  | 'edit'
  | 'start'
  | 'upload'
  | 'seal'
  | 'cancel'
  | 'review'
  | 'preview'
  | 'publish'
  | 'withdraw'
  | 'appeal'
  | 'trash'
  | 'retire'
  | 'moderate'
  | 'master';
export type VideoDraft = {
  title: string;
  context: string;
  subjectId?: string;
  /** The display holder is separate from the VideoWork and cannot change after upload starts. */
  galleryStorage?: VideoOccurrence;
  timelineId?: string;
  rights: VideoRights;
};
export type VideoSubmission = VideoDraft & {
  id: string;
  packageRevisionId: string;
  timelineId: string;
  revision: number;
  state: VideoSubmissionState;
  review: VideoReviewState;
  plan?: VideoPlan;
  counts?: VideoTrackCount[];
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  reservedParts: number;
  confirmedParts: number;
  confirmedBytes: number;
  verifiedParts: number;
  digest?: string;
  failure?: string;
  reason?: string;
  appeal?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  suspended: boolean;
  workSuspended: boolean;
  workRevision: number;
  actions: VideoAction[];
  publications: VideoPublication[];
};
export type VideoChange = { id: string; revision: number };
export type VideoQueue = 'mine' | 'review' | 'managed';
export type VideoCapabilities = { accountId: string; actions: VideoAction[]; queues: VideoQueue[] };
export type VideoWorkScope = { subjectId: string; context: string; realmId?: string };
export type VideoWorkPolicy = { subjectId: string; workRevision: number; workSuspended: boolean };
export type VideoRequest = {
  eligibility: { subjectId: string; occurrence: VideoOccurrence };
  policy: VideoWorkScope;
  restrict: VideoWorkScope & { workRevision: number; suspended: boolean; reason: string };
  capabilities: Record<string, never>;
  list: { queue: VideoQueue; subjectId?: string; cursor?: string };
  read: { id: string };
  create: VideoDraft;
  edit: VideoChange & { draft: VideoDraft };
  start: VideoChange & { plan: VideoPlan };
  reserve: { id: string; parts: VideoPart[] };
  inventory: { id: string; cursor?: string };
  seal: VideoChange & { counts: VideoTrackCount[] };
  cancel: VideoChange;
  review: VideoChange & { digest: string; decision: 'approved' | 'rejected'; reason: string };
  preview: { id: string; digest: string };
  master: { id: string; digest: string };
  publish: VideoChange & { subjectId: string } & VideoPublicationScope & {
      digest: string;
      featured: boolean;
      startsAt?: string;
      endsAt?: string;
      replace?: { id: string; revision: number };
    };
  withdraw: VideoChange & { subjectId: string; publicationId: string; publicationRevision: number; reason: string };
  appeal: VideoChange & { reason: string };
  trash: VideoChange;
  retire: VideoChange & { subjectId: string; digest: string; reason: string };
  moderate: VideoChange & { subjectId: string; reason: string; suspended: boolean };
  appearances: { subjectId: string; cursor?: string };
  summaries: { targets: VideoTarget[] };
  resolve: VideoTarget & { cursor?: string; spoilerLevel?: 0 | 1 | 2 };
  begin: VideoTarget & { publicationId: string; revision: number };
};
export type VideoResponse = {
  eligibility: VideoGalleryEligibility;
  retire: VideoChange & { state: 'retired' };
  policy: VideoWorkPolicy;
  restrict: VideoWorkPolicy;
  trash: VideoChange & { state: 'trashed' };
  cancel: VideoChange & { state: 'trashed' };
  capabilities: VideoCapabilities;
  list: { items: VideoSubmission[]; nextCursor: string | null };
  read: VideoSubmission;
  reserve: { slots: { part: VideoPart; url: string; mediaType: string; confirmed: boolean }[] };
  inventory: { items: (VideoPart & { confirmed: boolean })[]; nextCursor: string | null };
  preview: VideoPlayback;
  master: { baseUrl: string; trackId: number; count: number; expiresAt: string };
  appearances: { items: VideoPostAppearance[]; nextCursor: string | null };
  summaries: { items: { summary: VideoSummary | null; nextCursor: string | null }[] };
  resolve: VideoResolution;
  begin: VideoPlayback;
} & Record<
  'create' | 'edit' | 'start' | 'seal' | 'review' | 'publish' | 'withdraw' | 'appeal' | 'moderate',
  VideoSubmission
>;
export type VideoCallOptions = { signal?: AbortSignal; idempotencyKey?: string };
export type VideoClient = {
  [K in keyof VideoRequest]: (input: VideoRequest[K], options?: VideoCallOptions) => Promise<VideoResponse[K]>;
} & {
  upload(id: string, part: VideoPart, bytes: ArrayBuffer, signal?: AbortSignal): Promise<void>;
};

/** Resource operations are called by the same-origin media transport. */
type VideoUploadAdmission = { key: string; byteCount: number; sha256: string; mediaType: string };
export type VideoOperationRequest = VideoRequest & {
  'upload-admission': { packageRevisionId: string; name: string };
  confirm: { packageRevisionId: string; name: string; etag: string; byteCount: number; sha256: string };
  'playback-admission': { handle: string; name: string };
};
export type VideoOperationResponse = VideoResponse & {
  'upload-admission': VideoUploadAdmission;
  confirm: { confirmed: true };
  'playback-admission': VideoUploadAdmission & { etag: string; territories: string[] };
};

export function videoPartMediaType(part: Pick<VideoObjectPart, 'kind' | 'index'>): string {
  switch (part.kind) {
    case 'subtitle':
      return 'text/vtt';
    case 'poster':
    case 'preview':
      return 'image/jpeg';
    case 'master':
      return 'application/octet-stream';
    case 'audio':
      return part.index === 0 ? 'audio/mp4' : 'audio/iso.segment';
    default:
      return part.index === 0 ? 'video/mp4' : 'video/iso.segment';
  }
}
