import { WatchTools } from './watch-layout';
import { WatchIcon, WatchReader, type WatchSection } from './watch-reader';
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
  type RefObject,
} from 'react';
import { m } from '../paraglide/messages.js';
import { Chapters } from './chapters';
import type { WatchPanel } from './watch-surface';
import styles from './watch-layout.module.css';

const Transcript = lazy(() => import('./player/transcript').then(({ Transcript }) => ({ default: Transcript })));

type Media = {
  key: string;
  stage: RefObject<HTMLDivElement | null>;
  source: VideoSource | undefined;
  images: boolean;
  start: number;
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
  const prepare = useRef(media?.prepare);
  prepare.current = media?.prepare;

  useLayoutEffect(() => {
    if (reading && !current) setReading(undefined);
  }, [reading, current]);

  const source = media?.source;
  const stage = media?.stage;
  const video = media?.video;
  const start = media?.start ?? 0;
  const time = useMemo<WatchPanel['time']>(() => {
    if (!source) return;
    const duration = source.durationMs / 1000;
    return {
      timelineId: source.timelineId,
      duration,
      current: () => video?.currentTime ?? start,
      seek(seconds, origin) {
        if (!Number.isFinite(seconds) || seconds < 0 || seconds >= duration) return;
        if (video) video.currentTime = seconds;
        else prepare.current?.(seconds);
        // Only a link in the conversation may need to bring an off-screen picture back.
        const root = stage?.current;
        if (origin !== 'comment' || !root) return;
        const inset = parseFloat(getComputedStyle(root).scrollMarginBlockStart) || 0;
        if (root.getBoundingClientRect().top < inset) {
          root.scrollIntoView({ block: 'start' });
          (root.querySelector<HTMLElement>('[data-slot="video-player"]') ?? root).focus({ preventScroll: true });
        }
      },
    };
  }, [source, video, start, stage]);

  const panel = useMemo<WatchPanel>(
    () => ({
      id,
      tab: current?.tab,
      time,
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
          if (button?.isConnected) button.focus({ preventScroll: true });
        });
      },
    }),
    [id, key, current, time],
  );

  useLayoutEffect(() => {
    const reader = pane.current;
    if (!current || !reader || reader.contains(reader.ownerDocument.activeElement)) return;
    (reader.querySelector<HTMLElement>('[aria-selected=true]') ?? reader).focus({ preventScroll: true });
  }, [current]);

  if (!media) return;
  const { playback } = media;
  const sheet = media.images ? (playback ? playback.previews[0] : source?.chapterPreview) : undefined;
  return { media, panel, pane, current, chapters, sheet, transcript, seek: (seconds: number) => time?.seek(seconds) };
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
      {value && <Reader key={value.media.key} navigation={value} locale={locale} />}
      {description}
    </NavigationContext>
  );
}

function Reader({ navigation, locale }: { navigation: NonNullable<Navigation>; locale: string }) {
  const { media, panel, pane, chapters, sheet, transcript, seek, current: reading } = navigation;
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
          start={media.start}
          locale={locale}
          visible={reading?.tab === 'chapters'}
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
        reading?.transcript &&
        (media.failed ? (
          <div className={styles.status} role="status">
            {m.video_transcript_error({}, o)}
            <button type="button" className="ui-control" onClick={() => media.prepare()}>
              {m.video_transcript_retry({}, o)}
            </button>
          </div>
        ) : video && playback ? (
          <Suspense fallback={loading}>
            <Transcript
              page
              visible={reading?.tab === 'transcript'}
              video={video}
              playback={playback}
              locale={locale}
            />
          </Suspense>
        ) : (
          loading
        )),
    });
  }
  if (!sections.length) return null;
  return (
    <WatchTools>
      <div className={styles.actions} data-slot="watch-tools" hidden={!!reading}>
        {sections.map(({ tab, label }) => (
          <button
            type="button"
            key={tab}
            className="ui-touch-target"
            aria-expanded={reading?.tab === tab}
            aria-controls={reading && panel.id}
            onClick={(event) => panel.show(tab, event.currentTarget)}
          >
            <WatchIcon tab={tab} />
            {label}
          </button>
        ))}
      </div>
      {reading && (
        <WatchReader
          id={panel.id}
          pane={pane}
          locale={locale}
          active={reading.tab}
          sections={sections}
          select={(tab) => panel.show(tab, reading.trigger)}
          close={() => panel.close()}
        />
      )}
    </WatchTools>
  );
}
