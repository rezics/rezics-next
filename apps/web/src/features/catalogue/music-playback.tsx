import { MediaSequence } from '../../media/sequence';
import { CatalogueAudio } from '../../music/catalogue';
import { useDock } from '../../music/dock';
import { AnchoredDisclosure } from '../anchored-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Play, Repeat, SkipBack, SkipForward, X } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { spoilerLevel } from '../pages/shared';
import { OverviewContext } from '../pages/overview-context';
import { releaseUuid } from './release-fidelity/model';
import type { PartRow, PartStream } from './work-parts';
import { recordingType } from './contract/media-types';
import published from './public-recordings.json';

type Track = { recording: string; occurrence: string; title: string };
type QueueEntry = Track & { audio: File | string };

export function recordingTrack(
  subject: { id: string; type: string } | null | undefined,
  occurrence: string | undefined,
  label: string | undefined,
): Track[] {
  const title = label?.trim();
  return occurrence && title && subject?.type === recordingType && title !== subject.id
    ? [{ recording: subject.id, occurrence, title }]
    : [];
}

// The deployment publishes only recordings cleared for unrestricted public delivery.
// A catalogue URL, ownership declaration or matching title cannot supply bytes.
function publicAudio(recording: string) {
  const format = (published as Record<string, unknown>)[recording];
  if (releaseUuid.test(recording) && typeof format === 'string' && /^(mp3|m4a|ogg|wav|flac)$/.test(format))
    return '/recordings/' + recording + '.' + format;
}

export const PublicAudioContext = createContext(publicAudio);

type Playback = { queue: QueueEntry[]; play: (index: number) => void; locale: string };
const PlaybackContext = createContext<Playback | null>(null);

export function PlayRecording({ occurrence }: { occurrence: string }) {
  const playback = useContext(PlaybackContext);
  if (!playback) return null;
  const { queue, play, locale } = playback;
  const index = queue.findIndex((entry) => entry.occurrence === occurrence);
  if (index === -1) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      className="ui-touch-target shrink-0 px-2"
      aria-label={
        m.asset_media_play({}, { locale: locale as never }) + ' · ' + queue[index]!.title + ' · ' + (index + 1)
      }
      onClick={() => play(index)}
    >
      <Play aria-hidden className="size-4" />
    </Button>
  );
}

export function TrackPlayback({
  page,
  locale,
  children,
}: {
  page: { rows: PartRow[]; stream?: PartStream };
  locale: string;
  children: ReactNode;
}) {
  const threshold = useContext(OverviewContext)?.reader?.spoilerLevel ?? 0;
  if (!page.stream?.capabilities?.includes('playlist')) return children;
  const tracks = page.rows.flatMap(({ statement, summary, statementId }) => {
    return statement && spoilerLevel(statement) <= threshold
      ? recordingTrack(summary, statementId, summary?.label?.value)
      : [];
  });
  return (
    <MusicPlayback tracks={tracks} source={page} locale={locale} playlist>
      {children}
    </MusicPlayback>
  );
}

/** Bind files to a single current reading. Repeated positions deliberately share a recording. */
export function MusicPlayback({
  tracks,
  playlist = false,
  source,
  locale,
  children,
}: {
  tracks: Track[];
  playlist?: boolean;
  source?: object | undefined;
  locale: string;
  children?: ReactNode;
}) {
  const [scope, setScope] = useState({ source, generation: 0 });
  if (scope.source !== source) setScope({ source, generation: scope.generation + 1 });
  if (!tracks.length) return children;
  return (
    <Player
      key={JSON.stringify([scope.generation, locale, playlist, tracks])}
      tracks={tracks}
      locale={locale}
      playlist={playlist}
    >
      {children}
    </Player>
  );
}

function Player({
  tracks,
  locale,
  children,
  playlist,
}: {
  tracks: Track[];
  locale: string;
  children: ReactNode;
  playlist: boolean;
}) {
  const o = { locale: locale as never };
  const dock = useDock();
  const recordingUrl = useContext(PublicAudioContext);
  const [local, setLocal] = useState(new Map<string, File>());
  const [current, setCurrent] = useState<QueueEntry>();
  const [failed, setFailed] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const inputs = useRef<HTMLUListElement>(null);
  const active = useRef<{ source: string; local: boolean } | undefined>(undefined);
  const recordings = [...new Map(tracks.map((track) => [track.recording, track])).values()];
  const queue = tracks.flatMap((track) => {
    const file = local.get(track.recording) ?? recordingUrl(track.recording);
    return file ? [{ ...track, audio: file }] : [];
  });
  const index = queue.findIndex((entry) => entry.occurrence === current?.occurrence);
  function release(element: HTMLAudioElement) {
    if (!active.current) return;
    element.pause();
    element.removeAttribute('src');
    element.load();
    if (active.current.local) URL.revokeObjectURL(active.current.source);
    active.current = undefined;
  }
  function play(position: number) {
    const next = queue[position];
    const element = audio.current;
    if (!next || !element) return;
    dock?.close();
    release(element);
    const request = {
      source: typeof next.audio === 'string' ? next.audio : URL.createObjectURL(next.audio),
      local: typeof next.audio !== 'string',
    };
    active.current = request;
    element.src = request.source;
    setCurrent(next);
    setFailed(false);
    void element.play().catch(() => {
      if (active.current === request) setFailed(true);
    });
  }
  useLayoutEffect(() => {
    const element = audio.current!;
    const visibility = () => {
      if (document.hidden) element.pause();
    };
    const leave = () => {
      inputs.current?.querySelectorAll('input').forEach((input) => {
        input.value = '';
      });
      release(element);
      setCurrent(undefined);
      setFailed(false);
      setLocal(new Map());
      setRepeat(false);
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
      release(element);
    };
  }, []);
  useLayoutEffect(() => {
    if (dock?.current) audio.current?.pause();
  }, [dock?.current]);
  function choose(recording: string, file?: File) {
    if (current?.recording === recording) {
      release(audio.current!);
      setCurrent(undefined);
      setFailed(false);
    }
    const files = new Map(local);
    if (file) files.set(recording, file);
    else files.delete(recording);
    setLocal(files);
  }
  return (
    <PlaybackContext.Provider value={{ queue, play, locale }}>
      <div data-slot="music-playback" className="min-w-0 space-y-2">
        <CatalogueAudio tracks={tracks} />
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-1">
          {!!queue.length && (
            <Button type="button" className="ui-control rounded-full" onClick={() => play(0)}>
              <Play aria-hidden className="size-4" />
              {tracks.length === 1 ? m.asset_media_play({}, o) : m.music_playback_play({ count: queue.length }, o)}
            </Button>
          )}
          {playlist && queue.length > 0 && (
            <Button
              type="button"
              variant={repeat ? 'secondary' : 'ghost'}
              className="ui-touch-target"
              aria-pressed={repeat}
              onClick={() => setRepeat(!repeat)}
            >
              <Repeat aria-hidden className="size-4" />
              {m.collection_capability_repeat({}, o)}
            </Button>
          )}
          {playlist && queue.length > 1 && (
            <AnchoredDisclosure label={m.music_playback_playlist({}, o)} panelClassName="start-0 w-full max-w-md p-0">
              <div className="flex max-h-[min(60dvh,30rem)] flex-col">
                <MediaSequence
                  slot="playback-queue"
                  label={m.music_playback_playlist({}, o)}
                  locale={locale}
                  items={queue}
                  strategy={(entry, position) => ({
                    key: entry.occurrence,
                    current: position === index ? true : undefined,
                    title: entry.title,
                    marker: position + 1,
                    action: { select: () => play(position) },
                  })}
                />
              </div>
            </AnchoredDisclosure>
          )}
          <AnchoredDisclosure label={m.music_playback_local({}, o)}>
            <p className="mb-2 max-w-prose text-sm text-muted-foreground">{m.music_playback_notice({}, o)}</p>
            <ul ref={inputs} className="max-h-64 min-w-0 divide-y overflow-y-auto overscroll-contain">
              {recordings.map(({ recording, title }) => (
                <li key={recording} className="flex min-w-0 items-center gap-2 py-2 text-sm">
                  <label className="grid min-w-0 flex-1 items-center gap-1 sm:grid-cols-2">
                    <bdi className="wrap-anywhere font-medium">{title}</bdi>
                    <input
                      type="file"
                      accept="audio/*"
                      className="min-h-10 w-full min-w-0 file:me-2 file:min-h-10 file:cursor-pointer file:rounded-md file:bg-muted file:px-3"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        if (file) choose(recording, file);
                      }}
                    />
                  </label>
                  {local.has(recording) && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="size-10"
                      aria-label={m.music_playback_remove({}, o) + ' · ' + title}
                      onClick={(event) => {
                        const input = event.currentTarget.parentElement?.querySelector('input');
                        if (input) {
                          input.value = '';
                          input.focus();
                        }
                        choose(recording);
                      }}
                    >
                      <X aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </AnchoredDisclosure>
        </div>
        <div hidden={!current} className="min-w-0 space-y-2">
          <p aria-live="polite" className="text-sm font-medium wrap-anywhere">
            {current && (
              <>
                {index + 1} / {queue.length} · <bdi>{current.title}</bdi>
              </>
            )}
          </p>
          <div className="flex items-center gap-1">
            {queue.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                className="size-10 shrink-0"
                disabled={index < 1}
                aria-label={m.music_playback_previous({}, o)}
                onClick={() => play(index - 1)}
              >
                <SkipBack aria-hidden />
              </Button>
            )}
            <audio
              ref={audio}
              controls
              preload="none"
              aria-label={current?.title}
              className="h-11 min-w-0 flex-1"
              onEnded={() => {
                if (document.hidden || index < 0) return;
                if (index + 1 < queue.length) play(index + 1);
                else if (repeat) play(0);
              }}
              onPlaying={() => {
                dock?.close();
                setFailed(false);
              }}
              onError={() => {
                if (active.current) setFailed(true);
              }}
            />
            {queue.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                className="size-10 shrink-0"
                disabled={index + 1 >= queue.length}
                aria-label={m.music_playback_next({}, o)}
                onClick={() => play(index + 1)}
              >
                <SkipForward aria-hidden />
              </Button>
            )}
          </div>
          {failed && (
            <p role="alert" className="text-sm">
              {m.asset_media_audio_error({}, o)}
            </p>
          )}
        </div>
      </div>
      {children}
    </PlaybackContext.Provider>
  );
}
