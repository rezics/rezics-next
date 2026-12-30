/** One immutable open-audio submission and its exact public catalogue targets. */
export const MUSIC_CHUNK_BYTES = 384 * 1024;
export const MUSIC_MAX_BYTES = 64 * 1024 * 1024;
export const MUSIC_PAGE_SIZE = 20;
export const MUSIC_LICENSES = {
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
} as const;

export type MusicDraft = {
  recordingId: string;
  versionId: string;
  title: string;
  attribution: string;
  /** Public provenance, including tool and generation terms where applicable. */
  source: string;
  license: keyof typeof MUSIC_LICENSES;
  byteCount: number;
  sha256: string;
  mediaType: 'audio/wav' | 'audio/mpeg';
};

export type MusicRelease = MusicDraft & {
  id: string;
  /** Measured in seconds. Frames use the source sample rate and an exclusive end. */
  duration: number;
  sampleRate: number;
  channels: number;
  bpm?: number;
  loopMode?: 'loop' | 'once';
  loopStartFrame?: number;
  loopEndFrame?: number;
};

export type MusicSubmission = MusicRelease & {
  state: 'uploading' | 'pending' | 'published' | 'rejected';
  nextIndex: number;
};

export type MusicRequest = {
  create: MusicDraft & { rightsConfirmed: true };
  upload: { id: string; index: number; base64: string };
  submit: { id: string };
  list: { queue: 'mine' | 'review' | 'published'; cursor?: string };
  review: { id: string; sha256: string; approve: boolean };
  withdraw: { id: string };
  /** One current publication per supplied identity, at most MUSIC_PAGE_SIZE in total. */
  resolve: { recordingIds?: string[]; versionIds?: string[] };
  /** Preview authorizes a reviewer to inspect one pending file. */
  read: { id: string; index: number; preview?: boolean };
};

export type MusicResponse = {
  create: MusicSubmission;
  upload: MusicSubmission;
  submit: MusicSubmission;
  list: { items: MusicSubmission[]; next: string | null };
  review: MusicSubmission;
  withdraw: { id: string; state: 'trashed' };
  resolve: { items: MusicRelease[] };
  read: { index: number; base64: string; sha256: string };
};
