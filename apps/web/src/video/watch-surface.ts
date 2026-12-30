import type { VideoPlayback } from '@rezics/definitions/video';
import type { PlaybackFault } from './engine';
import type { VideoOption, SelectedTracks, VideoRequirements } from './resolve';

export type WatchWork = {
  owner: string;
  title: string;
  locale: string;
  option: Extract<VideoOption, { mode: 'stream' }>;
  playback: VideoPlayback;
  preferences: VideoRequirements;
  restore?: SelectedTracks | undefined;
  start: number;
  autoplay: boolean;
};

export type WatchBinding = {
  slot: HTMLDivElement;
  onPosition: (seconds: number) => void;
  onFault: (reason: PlaybackFault, tracks?: SelectedTracks | null) => void;
};

export type WatchSession = WatchWork & {
  href: string;
  host: HTMLDivElement;
  bound?: boolean;
  binding?: WatchBinding | undefined;
  video?: HTMLVideoElement | undefined;
};

// Preserve playback and focus across moves where the DOM supports a state-preserving move.
export function moveSurface(host: HTMLElement, target: HTMLElement) {
  if (host.parentElement === target) return;
  if (host.isConnected && target.isConnected && typeof target.moveBefore === 'function') target.moveBefore(host, null);
  else target.append(host);
}
