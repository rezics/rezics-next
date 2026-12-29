import type { VideoChapter, VideoPart, VideoPlan, VideoTrackCount } from '@rezics/definitions/video';

export type VideoInspection = {
  durationMs: number;
  chapters?: VideoChapter[];
  width: number;
  height: number;
  codec: string;
  rotation: number;
  videoCopy: boolean;
  audio: { id: number; language: string; name: string; codec: string; copy: boolean; supported: boolean }[];
  dropped: string[];
  warnings: string[];
  /** Short side in pixels, including portrait sources. */
  heights: number[];
};

export type VideoChoices = {
  heights: number[];
  audioIds: number[];
  posterMs?: number;
  previews?: boolean;
  captions?: { file: Blob; language: string; kind: 'captions' | 'subtitles' }[];
  retainSource?: boolean;
};

export type VideoProgress = {
  conversion: number;
  producedBytes: number;
  confirmedBytes: number;
  producedParts: number;
  confirmedParts: number;
};

export type VideoProduction = { counts: VideoTrackCount[] };
export type VideoUpload = (part: VideoPart, bytes: ArrayBuffer, signal: AbortSignal) => Promise<void>;
export type VideoTransfer = {
  accountId: string;
  sessionId: string;
  upload: VideoUpload;
  signal: AbortSignal;
  onProgress?: (value: VideoProgress) => void;
};

export type ProducedPart = { part: VideoPart; bytes: ArrayBuffer };
export type WorkerTask =
  | { type: 'inspect'; file: File }
  | { type: 'plan'; file: File; choices: VideoChoices }
  | { type: 'produce'; file: File; choices: VideoChoices; plan: VideoPlan };
export type WorkerCommand = (WorkerTask & { aacUrl: string }) | { type: 'admitted' };
export type WorkerUpdate =
  | { type: 'error'; message: string }
  | { type: 'progress'; conversion: number }
  | ({ type: 'part' } & ProducedPart)
  | { type: 'inspect'; result: VideoInspection }
  | { type: 'plan'; result: VideoPlan }
  | { type: 'produce'; result: VideoProduction };
