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
import {
  moveSurface,
  PlayerNavigationContext,
  type WatchBinding,
  type WatchSession,
  type WatchWork,
} from './watch-surface';

type Playback = {
  current: WatchSession | undefined;
  open: (work: WatchWork) => void;
  close: (host: HTMLElement) => void;
  attach: (host: HTMLElement, binding: WatchBinding | undefined) => void;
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
    (work: WatchWork) => {
      const host = document.createElement('div');
      host.dataset.slot = 'video-surface';
      set({ ...work, host, href: router.state.location.href });
    },
    [router],
  );
  const close = useCallback((host: HTMLElement) => {
    set((item) => (item?.host === host ? undefined : item));
  }, []);
  const attach = useCallback((host: HTMLElement, binding: WatchBinding | undefined) => {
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
              <PlayerNavigationContext value={current.binding?.navigation}>
                <WatchPlayer work={current} ready={ready} close={close} />
              </PlayerNavigationContext>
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

export function WatchSlot({
  work,
  navigation,
  onPosition,
  onFault,
}: Omit<WatchBinding, 'slot'> & { work: WatchSession }) {
  const { attach } = usePlayback()!;
  const { host } = work;
  const slotRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onPosition, onFault });
  callbacks.current = { onPosition, onFault };
  useLayoutEffect(() => {
    const slot = slotRef.current!;
    if (!host.isConnected) slot.append(host);
    attach(host, {
      slot,
      navigation,
      onPosition: (seconds) => callbacks.current.onPosition(seconds),
      onFault: (reason, tracks) => callbacks.current.onFault(reason, tracks),
    });
  }, [attach, host, navigation]);
  useLayoutEffect(
    () => () => {
      if (host.isConnected) moveSurface(host, document.body);
      attach(host, undefined);
    },
    [attach, host],
  );
  return <div ref={slotRef} data-slot="watch-slot" className="w-full min-w-0 scroll-mt-(--video-top)" />;
}
