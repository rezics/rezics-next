import { Tabs } from '@base-ui/react/tabs';
import type { VideoPlayback } from '@rezics/definitions/video';
import { chaptersTrack, useActiveTextCues } from '@videojs/react';
import { ChevronRight, GalleryHorizontalEnd, ListVideo, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { videoTime } from '../links';
import { previewUrl } from './timeline';
import { Transcript } from './transcript';
import styles from './player.module.css';
import css from './watch-panel.module.css';

type Section = 'chapters' | 'transcript' | 'screenshots';
const sections = ['chapters', 'transcript', 'screenshots'] as const;

function ChapterTitle({ fallback }: { fallback: string }) {
  const [current] = useActiveTextCues(chaptersTrack);
  return <bdi>{current?.text || fallback}</bdi>;
}

function Chapters({ video, playback }: { video: HTMLVideoElement; playback: VideoPlayback }) {
  const [current] = useActiveTextCues(chaptersTrack);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = active.current;
    const list = button?.parentElement;
    if (!button || !list || list.matches(':focus-within, :hover')) return;
    const top = button.offsetTop;
    if (top < list.scrollTop || top + button.clientHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top - (list.clientHeight - button.clientHeight) / 2;
  }, [current]);
  return (
    <div className={css.chapters}>
      {playback.chapters?.map(({ startMs, title }) => {
        const selected = current?.startTime === startMs / 1000;
        const src = previewUrl(playback, startMs);
        return (
          <button
            key={startMs}
            ref={selected ? active : undefined}
            className={css.chapter}
            type="button"
            aria-current={selected || undefined}
            onClick={() => {
              video.currentTime = startMs / 1000;
            }}
          >
            {src && (
              <img
                src={src}
                loading="lazy"
                alt=""
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            )}
            <span>
              <bdi>{title}</bdi>
              <span dir="ltr" className={css.time}>
                {videoTime(startMs)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function useWatchPanel(
  host: HTMLElement | null,
  video: HTMLVideoElement | undefined,
  playback: VideoPlayback | undefined,
  locale: string,
  captures: { count: number; gallery: ReactNode },
  browser: boolean,
) {
  const id = useId();
  const [tab, setTab] = useState<Section>();
  const [native, setNative] = useState(false);
  useEffect(() => {
    if (!host) return;
    const doc = host.ownerDocument;
    const sync = () => setNative(doc.fullscreenElement === host);
    sync();
    doc.addEventListener('fullscreenchange', sync);
    return () => doc.removeEventListener('fullscreenchange', sync);
  }, [host]);
  const fullscreen = browser || native;
  const transcript = fullscreen && !!playback?.subtitles.length;
  const [shown, setOpen] = useState(false);
  const open = shown && !!video && (tab !== 'transcript' || transcript);
  useEffect(() => {
    if (!open && shown) setOpen(false);
  }, [open, shown]);
  const opener = useRef<HTMLButtonElement>(null);
  const pane = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open || !tab) return;
    // Release track readers on close, also when reduced motion disables the transition.
    let current = true;
    const transitions = pane.current?.getAnimations() ?? [];
    void Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (current) setTab(undefined);
    });
    return () => {
      current = false;
    };
  }, [open, tab]);
  const labels = {
    chapters: m.video_player_chapters({}, { locale: locale as never }),
    transcript: m.video_player_transcript({}, { locale: locale as never }),
    screenshots: m.video_player_screenshots({}, { locale: locale as never }),
  };
  const available = {
    chapters: !!playback?.chapters?.length,
    transcript,
    screenshots: captures.count > 0 || (open && tab === 'screenshots'),
  };
  const close = () => {
    setOpen(false);
    const target = opener.current?.isConnected && opener.current.getClientRects().length ? opener.current : host;
    target?.focus({ preventScroll: true });
  };
  const show = (section: Section, trigger?: HTMLButtonElement | null, focus = true) => {
    opener.current = trigger ?? host?.querySelector<HTMLButtonElement>('[data-settings-button]') ?? null;
    setTab(section);
    setOpen(true);
    if (host && host.clientWidth < 680 && !host.matches(':fullscreen,[data-browser-fullscreen]'))
      host.scrollIntoView({ block: 'start' });
    if (focus)
      requestAnimationFrame(() =>
        pane.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true }),
      );
  };
  const chapters = available.chapters && (
    <button
      type="button"
      data-watch-button="chapters"
      className={styles.chapterButton}
      aria-label={labels.chapters}
      aria-controls={id}
      aria-expanded={open && tab === 'chapters'}
      onClick={(event) => {
        if (open && tab === 'chapters') close();
        else show('chapters', event.currentTarget, event.detail === 0);
      }}
    >
      <ListVideo />
      <ChapterTitle fallback={labels.chapters} />
      <ChevronRight className={styles.arrow} />
    </button>
  );
  const rail = video && (
    <aside
      ref={pane}
      className={css.rail}
      data-watch-panel=""
      data-interactive=""
      data-open={open || undefined}
      id={id}
      inert={!open}
      aria-label={tab ? labels[tab] : undefined}
      onPointerUp={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
        event.stopPropagation();
      }}
    >
      {tab && available[tab] && (
        <Tabs.Root
          className={css.inner}
          value={tab}
          onValueChange={(value) => {
            if (value === 'chapters' || value === 'transcript' || value === 'screenshots') setTab(value);
          }}
        >
          <div className={css.head}>
            <Tabs.List className={css.tabs} aria-label={labels[tab]}>
              {sections.map(
                (section) =>
                  available[section] && (
                    <Tabs.Tab key={section} value={section} className={css.tab} aria-label={labels[section]}>
                      {section === 'screenshots' && available.chapters && available.transcript ? (
                        <GalleryHorizontalEnd size={20} aria-hidden />
                      ) : (
                        labels[section]
                      )}
                    </Tabs.Tab>
                  ),
              )}
            </Tabs.List>
            <button
              type="button"
              className={styles.button}
              aria-label={m.video_player_close({}, { locale: locale as never })}
              onClick={close}
            >
              <X />
            </button>
          </div>
          {available.chapters && playback && (
            <Tabs.Panel value="chapters" className={css.content}>
              <Chapters video={video} playback={playback} />
            </Tabs.Panel>
          )}
          {available.transcript && playback && (
            <Tabs.Panel value="transcript" className={css.content}>
              <Transcript video={video} playback={playback} locale={locale} />
            </Tabs.Panel>
          )}
          {available.screenshots && (
            <Tabs.Panel value="screenshots" className={css.content}>
              {captures.gallery}
            </Tabs.Panel>
          )}
        </Tabs.Root>
      )}
    </aside>
  );
  return {
    open,
    fullscreen,
    close,
    chapters,
    rail,
    transcript: transcript ? () => show('transcript') : undefined,
    screenshots: () => show('screenshots'),
    openPreview: () => show('screenshots', host?.querySelector<HTMLButtonElement>('[data-capture-button]')),
  };
}
