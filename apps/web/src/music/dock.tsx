import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MusicCall } from '@rezics/client/music-library';
import type { MusicRelease } from '@rezics/operations/music';
import { useQueryClient } from '@tanstack/react-query';
import { readerSessionSource } from '../reader/lifetime/index';

export type Playlist = { items: MusicRelease[]; index: number; call: MusicCall; preview?: boolean };
type Active = Playlist & { context: AudioContext | null };
type Dock = { play: (list: Playlist) => void; close: () => void; current: string | undefined };
const Playback = createContext<Dock | null>(null);
const Controls = lazy(() => import('./controls'));
export const useDock = () => useContext(Playback);

export function MusicDockProvider({ children }: { children: ReactNode }) {
  const session = readerSessionSource(useQueryClient());
  const [active, set] = useState<Active>();
  const close = useCallback(() => set(undefined), []);
  const play = useCallback((list: Playlist) => {
    if (!list.items[list.index]) return;
    let context: AudioContext | null = null;
    try {
      context = new AudioContext({ sampleRate: list.items[list.index]!.sampleRate });
      void context.resume().catch(() => {});
    } catch {
      /* The media element remains usable without a native-rate AudioContext. */
    }
    set({ ...list, context });
  }, []);
  useLayoutEffect(() => {
    if (!active) return;
    const epoch = session.snapshot();
    const off = session.subscribe(() => {
      if (session.snapshot() !== epoch) close();
    });
    window.addEventListener('pagehide', close);
    return () => {
      off();
      window.removeEventListener('pagehide', close);
      void active.context?.close().catch(() => {});
    };
  }, [active, close, session]);
  const current = active?.items[active.index]?.id;
  const value = useMemo(() => ({ play, close, current }), [play, close, current]);
  return (
    <Playback.Provider value={value}>
      {children}
      {active && (
        <Suspense fallback={null}>
          <div aria-hidden className="h-24 sm:h-16" />
          <Controls key={current} list={active} close={close} play={play} />
        </Suspense>
      )}
    </Playback.Provider>
  );
}
