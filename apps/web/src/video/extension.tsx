import type { VideoPlayback } from '@rezics/definitions/video';
import { createContext, type ComponentType } from 'react';

export type VideoExtensionProps = {
  video: HTMLVideoElement;
  playback: VideoPlayback;
  locale: string;
  host: HTMLElement;
};

/** Both slots belong to the same admitted recording and its fullscreen container. */
export const VideoExtensionContext = createContext<{
  Layer: ComponentType<VideoExtensionProps>;
  Controls: ComponentType<VideoExtensionProps>;
} | null>(null);
