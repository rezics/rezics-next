import { Tabs } from '@base-ui/react/tabs';
import type { VideoPlayback, VideoSource } from '@rezics/definitions/video';
import { X } from 'lucide-react';
import {
  createContext,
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
  source: VideoSource;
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
  const chapters = media?.playback ? media.playback.chapters : media?.source.chapters;
  const transcript = media?.playback
    ? media.playback.subtitles.length > 0
    : !!media?.source.tracks.some((track) => track.kind === 'subtitle');
  const current =
    reading && reading.key === key && (reading.tab === 'chapters' ? chapters?.length : transcript)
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
  const sheet = media.images ? (playback ? playback.previews[0] : source.chapterPreview) : undefined;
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
  const both = !!chapters?.length && transcript;
  const labels = { chapters: m.video_player_chapters({}, o), transcript: m.video_player_transcript({}, o) };
  const loading = (
    <div className={styles.status} role="status">
      {m.video_transcript_load({}, o)}
    </div>
  );
  return (
    <aside
      id={panel.id}
      ref={pane}
      className={styles.reader}
      data-slot="watch-reader"
      data-watch-panel=""
      tabIndex={-1}
      aria-label={labels[reading.tab]}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        panel.close();
      }}
    >
      <PanelRoot tabs={both} active={reading.tab} select={(tab) => panel.show(tab, reading.trigger)}>
        <div className={styles.head}>
          {both ? (
            <Tabs.List className={styles.tabs} aria-label={labels[reading.tab]}>
              <Tabs.Tab value="chapters">{labels.chapters}</Tabs.Tab>
              <Tabs.Tab value="transcript">{labels.transcript}</Tabs.Tab>
            </Tabs.List>
          ) : (
            <h2>{labels[reading.tab]}</h2>
          )}
          <button
            type="button"
            className="ui-control"
            aria-label={m.video_player_close({}, o)}
            onClick={() => panel.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        {!!chapters?.length && (
          <PanelBody tabs={both} tab="chapters">
            <Chapters
              page
              visible={reading.tab === 'chapters'}
              chapters={chapters}
              video={video}
              sheet={sheet}
              seek={seek}
            />
          </PanelBody>
        )}
        {transcript && (
          <PanelBody tabs={both} tab="transcript">
            {reading.transcript &&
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
                    visible={reading.tab === 'transcript'}
                    video={video}
                    playback={playback}
                    locale={locale}
                  />
                </Suspense>
              ) : (
                loading
              ))}
          </PanelBody>
        )}
      </PanelRoot>
    </aside>
  );
}

function PanelRoot({
  tabs,
  active,
  select,
  children,
}: {
  tabs: boolean;
  active: Tab;
  select: (tab: Tab) => void;
  children: ReactNode;
}) {
  if (!tabs) return <div className={styles.inner}>{children}</div>;
  return (
    <Tabs.Root
      className={styles.inner}
      value={active}
      onValueChange={(tab) => {
        if (tab === 'chapters' || tab === 'transcript') select(tab);
      }}
    >
      {children}
    </Tabs.Root>
  );
}

function PanelBody({ tabs, tab, children }: { tabs: boolean; tab: Tab; children: ReactNode }) {
  const slot = tab === 'transcript' ? 'video-transcript-reader' : 'video-chapters-reader';
  return tabs ? (
    <Tabs.Panel value={tab} className={styles.content} data-slot={slot} keepMounted>
      {children}
    </Tabs.Panel>
  ) : (
    <div className={styles.content} data-slot={slot}>
      {children}
    </div>
  );
}
