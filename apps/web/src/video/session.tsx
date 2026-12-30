import type { VideoPlayback } from '@rezics/definitions/video';
import { useRouter } from '@tanstack/react-router';
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useSession } from '../session/query';
import type { PlaybackFault } from './engine';
import type { VideoOption, SelectedTracks, VideoRequirements } from './resolve';

type Media = {
  key: string;
  video: HTMLVideoElement | undefined;
  playback: VideoPlayback | undefined;
  prepare: () => void;
  failed: boolean;
};

const MediaContext = createContext<Media | undefined>(undefined);
const PublishContext = createContext<((value: Media | undefined) => void) | undefined>(undefined);
export const useWatchMedia = () => useContext(MediaContext);

/** Only the description of this work may read the admitted tracks. */
export function WatchMediaProvider({ children }: { children: ReactNode }) {
  const [media, set] = useState<Media>();
  return (
    <PublishContext value={set}>
      <MediaContext value={media}>{children}</MediaContext>
    </PublishContext>
  );
}

export function useTranscriptSource(media: Media | undefined) {
  const publish = useContext(PublishContext);
  const prepare = useRef(media?.prepare);
  prepare.current = media?.prepare;
  const key = media?.key;
  const video = media?.video;
  const playback = media?.playback;
  const failed = media?.failed;
  useLayoutEffect(() => {
    if (!publish || !key) return;
    publish({ key, video, playback, failed: !!failed, prepare: () => prepare.current?.() });
    return () => publish(undefined);
  }, [key, publish, video, playback, failed]);
}

type Work = {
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

type Binding = {
  slot: HTMLDivElement;
  onPosition: (seconds: number) => void;
  onFault: (reason: PlaybackFault, tracks?: SelectedTracks | null) => void;
};

export type WatchSession = Work & {
  href: string;
  host: HTMLDivElement;
  bound?: boolean;
  binding?: Binding | undefined;
  video?: HTMLVideoElement | undefined;
};
type Playback = {
  current: WatchSession | undefined;
  open: (work: Work) => void;
  close: (host: HTMLElement) => void;
  attach: (host: HTMLElement, binding: Binding | undefined) => void;
};

const PlaybackContext = createContext<Playback | null>(null);
export const usePlayback = () => useContext(PlaybackContext);
const WatchPlayer = lazy(() => import('./watch-player'));

/** Retain only the active decoder across client-side navigation. Page actions and
 * reading stay in the route and are rebound after a fresh source admission. */
export function VideoPlaybackProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [current, set] = useState<WatchSession>();
  const open = useCallback(
    (work: Work) => {
      const host = document.createElement('div');
      host.dataset.slot = 'video-surface';
      set({ ...work, host, href: router.state.location.href });
    },
    [router],
  );
  const close = useCallback((host: HTMLElement) => {
    set((item) => (item?.host === host ? undefined : item));
  }, []);
  const attach = useCallback((host: HTMLElement, binding: Binding | undefined) => {
    set((item) => (item?.host === host ? { ...item, binding, bound: true } : item));
  }, []);
  const ready = useCallback((host: HTMLElement, video: HTMLVideoElement) => {
    set((item) => (item?.host === host ? { ...item, video } : item));
  }, []);
  const value = useMemo(() => ({ current, open, close, attach }), [current, open, close, attach]);
  return (
    <PlaybackContext value={value}>
      {children}
      {current && (
        <Lifetime work={current} close={close}>
          {createPortal(
            <Suspense fallback={null}>
              <WatchPlayer work={current} ready={ready} close={close} />
            </Suspense>,
            current.host,
          )}
        </Lifetime>
      )}
    </PlaybackContext>
  );
}

function Lifetime({ work, close, children }: { work: WatchSession; close: Playback['close']; children: ReactNode }) {
  const { state, subject, csrfToken } = useSession();
  const { host } = work;
  const initial = useRef({ host, state, subject, csrfToken });
  useLayoutEffect(() => {
    if (initial.current.host !== host) initial.current = { host, state, subject, csrfToken };
    const prior = initial.current;
    if (prior.state !== state || prior.subject !== subject || prior.csrfToken !== csrfToken) close(host);
  }, [host, state, subject, csrfToken, close]);
  useLayoutEffect(() => {
    const retire = () => close(host);
    window.addEventListener('pagehide', retire);
    return () => {
      window.removeEventListener('pagehide', retire);
      host.remove();
    };
  }, [host, close]);
  return children;
}

export function WatchSlot({ work, onPosition, onFault }: Omit<Binding, 'slot'> & { work: WatchSession }) {
  const { attach } = usePlayback()!;
  const { host } = work;
  const callbacks = useRef({ onPosition, onFault });
  callbacks.current = { onPosition, onFault };
  const ref = useCallback(
    (slot: HTMLDivElement | null) => {
      if (!slot) {
        if (host.isConnected) moveSurface(host, document.body);
        attach(host, undefined);
        return;
      }
      if (!host.isConnected) slot.append(host);
      attach(host, {
        slot,
        onPosition: (seconds) => callbacks.current.onPosition(seconds),
        onFault: (reason, tracks) => callbacks.current.onFault(reason, tracks),
      });
    },
    [attach, host],
  );
  return <div ref={ref} data-slot="watch-slot" className="w-full min-w-0 scroll-mt-(--video-top)" />;
}

export function moveSurface(host: HTMLElement, target: HTMLElement) {
  if (host.parentElement === target) return;
  if (host.isConnected && target.isConnected && typeof target.moveBefore === 'function') target.moveBefore(host, null);
  else target.append(host);
}
