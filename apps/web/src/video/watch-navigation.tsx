import { WatchReader, type WatchSection } from './watch-reader';
import { SequenceContext } from './sequence-panel';
import type { VideoPlayback, VideoSource } from '@rezics/definitions/video';
import {
  createContext,
  useContext,
  lazy,
  Suspense,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { m } from '../paraglide/messages.js';
import { Chapters } from './chapters';
import type { WatchPanel } from './watch-surface';
import styles from './watch-layout.module.css';

const Transcript = lazy(() => import('./player/transcript').then(({ Transcript }) => ({ default: Transcript })));

type Media = {
  key: string;
  source: VideoSource | undefined;
  images: boolean;
  video: HTMLVideoElement | undefined;
  playback: VideoPlayback | undefined;
  prepare: (seconds?: number) => void;
  failed: boolean;
};

type Tab = NonNullable<WatchPanel['tab']>;
type Reading = { key: string; tab: Tab; trigger: HTMLButtonElement; transcript: boolean };

export function useWatchNavigation(media: Media | undefined) {
  const id = useId();
  const [reading, setReading] = useState<Reading>();
  const key = media?.key;
  const chapters = media?.playback ? media.playback.chapters : media?.source?.chapters;
  const transcript = media?.playback
    ? media.playback.subtitles.length > 0
    : !!media?.source?.tracks.some((track) => track.kind === 'subtitle');
  const sequence = useContext(SequenceContext);
  const current =
    reading &&
    reading.key === key &&
    (reading.tab === 'sequence' ? sequence?.label : reading.tab === 'chapters' ? chapters?.length : transcript)
      ? reading
      : undefined;
  const pane = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const prepare = useRef(media?.prepare);
  prepare.current = media?.prepare;

  useLayoutEffect(() => {
    if (reading && !current) setReading(undefined);
  }, [reading, current]);

  const panel = useMemo<WatchPanel>(
    () => ({
      id,
      tab: current?.tab,
      show(tab, trigger) {
        if (!key) return;
        setReading({ key, tab, trigger, transcript: tab === 'transcript' || !!current?.transcript });
        if (tab === 'transcript') prepare.current?.();
      },
      close(restore = true) {
        setReading(undefined);
        if (!restore) return;
        requestAnimationFrame(() => {
          const button = current?.trigger;
          const target = button?.isConnected && button.getClientRects().length ? button : toggle.current;
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'nearest' });
        });
      },
    }),
    [id, key, current],
  );

  useLayoutEffect(() => {
    const reader = pane.current;
    if (!current || !reader || reader.contains(reader.ownerDocument.activeElement)) return;
    (reader.querySelector<HTMLElement>('[aria-selected=true]') ?? reader).focus({ preventScroll: true });
    const stage = reader.parentElement;
    if (stage && !stage.querySelector('[data-theater]')) stage.scrollIntoView({ block: 'start' });
    else reader.scrollIntoView({ block: 'nearest' });
  }, [current]);

  if (!media) return;
  const { source, video, playback } = media;
  const sheet = media.images ? (playback ? playback.previews[0] : source?.chapterPreview) : undefined;
  function seek(seconds: number) {
    if (video) video.currentTime = seconds;
    else prepare.current?.(seconds);
  }
  return { media, panel, pane, toggle, current, chapters, sheet, transcript, seek };
}

type Navigation = ReturnType<typeof useWatchNavigation>;
export const NavigationContext = createContext<Navigation>(undefined);

export function WatchNavigation({
  value,
  description,
  locale,
}: {
  value: Navigation;
  description: ReactNode;
  locale: string;
}) {
  const register = useContext(SequenceContext)?.setStage;
  const panel = value?.panel;
  useLayoutEffect(() => {
    if (!panel || !register) return;
    register(panel);
    return () => register(undefined);
  }, [register, panel]);
  return (
    <NavigationContext value={value}>
      {value?.current && <Reader key={value.media.key} navigation={value} reading={value.current} locale={locale} />}
      {description}
    </NavigationContext>
  );
}

function Reader({
  navigation,
  reading,
  locale,
}: {
  navigation: NonNullable<Navigation>;
  reading: Reading;
  locale: string;
}) {
  const { media, panel, pane, chapters, sheet, transcript, seek } = navigation;
  const { video, playback } = media;
  const o = { locale: locale as never };
  const sequence = useContext(SequenceContext);
  const sections: WatchSection[] = [];
  if (sequence?.label)
    sections.push({
      tab: 'sequence',
      label: sequence.label,
      body: <div ref={sequence.setSlot} className={styles.content} />,
    });
  if (chapters?.length)
    sections.push({
      tab: 'chapters',
      label: m.video_player_chapters({}, o),
      body: (
        <Chapters
          page
          locale={locale}
          visible={reading.tab === 'chapters'}
          chapters={chapters}
          video={video}
          sheet={sheet}
          seek={seek}
        />
      ),
    });
  if (transcript) {
    const loading = (
      <div className={styles.status} role="status">
        {m.video_transcript_load({}, o)}
      </div>
    );
    sections.push({
      tab: 'transcript',
      label: m.video_player_transcript({}, o),
      body:
        reading.transcript &&
        (media.failed ? (
          <div className={styles.status} role="status">
            {m.video_transcript_error({}, o)}
            <button type="button" className="ui-control" onClick={() => media.prepare()}>
              {m.video_transcript_retry({}, o)}
            </button>
          </div>
        ) : video && playback ? (
          <Suspense fallback={loading}>
            <Transcript page visible={reading.tab === 'transcript'} video={video} playback={playback} locale={locale} />
          </Suspense>
        ) : (
          loading
        )),
    });
  }
  return (
    <WatchReader
      id={panel.id}
      pane={pane}
      locale={locale}
      active={reading.tab}
      sections={sections}
      select={(tab) => panel.show(tab, reading.trigger)}
      close={() => panel.close()}
    />
  );
}
