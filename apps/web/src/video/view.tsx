import type { VideoPlayback, VideoResolution } from '@rezics/definitions/video';
import { YouTubePlayer } from '@rezics/ui/gallery';
import { Button } from '@rezics/ui/shadcn/button';
import { lazy, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { videoHref, videoTime } from './links';
import {
  equivalentStream,
  resolveVideo,
  resumePoint,
  type VideoOption,
  type VideoRequirements,
  type WatchChoice,
} from './resolve';
import {
  DeviceChoice,
  LanguageSelection,
  playbackTarget,
  SourceAction,
  VideoReaderContext,
  type ViewProps,
} from './sources';
import { videoPoster, type PlaybackFault } from './engine';

const Stream = lazy(async () => ({ default: (await import('./stream')).Stream }));
const LocalVideo = lazy(async () => ({ default: (await import('./stream')).LocalVideo }));
type Player =
  | { option: Extract<VideoOption, { mode: 'youtube' }>; start: number }
  | { option: Extract<VideoOption, { mode: 'stream' }>; start: number; playback: VideoPlayback };
type Admission = { delivery: VideoResolution; destinations: WatchChoice[] | null; cursor?: string };
type Cue = { timelineId: string; seconds: number };
const pageSize = 12;

function requestFault(error: unknown): PlaybackFault {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
  return typeof status === 'number' && [401, 403, 404, 409, 410].includes(status) ? 'access' : 'media';
}

function useVisit(incarnation: unknown) {
  const session = useSession();
  const [suspended, setSuspended] = useState(false);
  const identity = useRef({ incarnation, session, visit: 1 });
  const last = identity.current;
  if (
    last.incarnation !== incarnation ||
    last.session.state !== session.state ||
    last.session.subject !== session.subject ||
    last.session.csrfToken !== session.csrfToken
  ) {
    identity.current = { incarnation, session, visit: last.visit + 1 };
  }
  useLayoutEffect(() => {
    const retire = () => {
      identity.current.visit++;
      setSuspended(true);
    };
    const reload = () => setSuspended(false);
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', reload);
    return () => {
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', reload);
    };
  }, []);
  return {
    visit: identity.current.visit,
    reader: session.subject ?? null,
    checking: session.state === 'unknown',
    admitted: !suspended && (session.state === 'signed-out' || session.state === 'signed-in'),
  };
}

export function VideoView(props: ViewProps) {
  const { visit, reader, admitted, checking } = useVisit(props.incarnation);
  const { locale, conceal, screen, spoilerLevel, requirements, showPoster } = props;
  const key = JSON.stringify([
    visit,
    playbackTarget(props),
    locale,
    conceal,
    screen,
    spoilerLevel,
    requirements,
    showPoster,
  ]);
  if (!admitted)
    return screen ? null : (
      <p role="status">
        {checking
          ? m.subject_gallery_loading({}, { locale: locale as never })
          : m.own_media_container_unavailable({}, { locale: locale as never })}
      </p>
    );
  return <Viewer key={key} {...props} reader={reader} />;
}

function Viewer(props: ViewProps & { reader: string | null }) {
  const { title, locale, occurrence, reference, reader, screen, expandable, standaloneHref, realm } = props;
  const o = { locale: locale as never };
  const client = useContext(VideoReaderContext);
  const target = playbackTarget(props);
  const [revealed, setRevealed] = useState(!props.conceal);
  const [page, setPage] = useState<Admission | null>();
  const [pending, setPending] = useState(false);
  const [offset, setOffset] = useState(0);
  const [active, setActive] = useState<Player>();
  const [starting, setStarting] = useState<string>();
  const [file, setFile] = useState<File>();
  const [fault, setFault] = useState<PlaybackFault>();
  const [manual, setManual] = useState<string>();
  const [preferences, setPreferences] = useState<VideoRequirements>(props.requirements ?? {});
  const read = useRef<AbortController | null>(null);
  const request = useRef<AbortController | null>(null);
  const cue = useRef<Cue | undefined>(undefined);
  const [shownCue, setShownCue] = useState<Cue>();
  const attempted = useRef(new Set<string>());
  const fallback = useRef(false);
  const focus = useRef<HTMLDivElement>(null);
  const retryingPoster = useRef<HTMLElement | null>(null);
  const failedRead = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const row = retryingPoster.current;
    if (pending || !row) return;
    retryingPoster.current = null;
    if (document.activeElement !== document.body) return;
    const button = row.isConnected ? row.querySelector<HTMLButtonElement>('[data-slot="video-choice"] button') : null;
    (button ?? failedRead.current)?.focus();
  }, [page, pending]);

  function stop() {
    request.current?.abort();
    setStarting(undefined);
    setActive(undefined);
    setFile(undefined);
  }

  async function load(cursor?: string) {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    const signal = controller.signal;
    setPending(true);
    try {
      const [delivery, destinations] = await Promise.all([
        client.resolve({ ...target, ...(cursor && { cursor }) }, { signal }),
        screen || reference.packageRevisionId || cursor ? [] : client.watch(props, reader, signal).catch(() => null),
      ]);
      if (signal.aborted) return;
      if (!Array.isArray(delivery.sources) || typeof delivery.blocked !== 'boolean')
        throw new Error('Invalid video resolution');
      const provider = active?.option;
      if (
        delivery.blocked !== false ||
        (!cursor &&
          provider?.mode === 'youtube' &&
          !destinations?.some(({ statement }) => statement === provider.choice.statement))
      )
        stop();
      setPage({ delivery, destinations, ...(cursor && { cursor }) });
      setOffset(0);
    } catch {
      if (signal.aborted) return;
      stop();
      setPage(null);
    } finally {
      if (!signal.aborted) setPending(false);
    }
  }
  useLayoutEffect(() => {
    if (!revealed) return;
    let live = true;
    queueMicrotask(() => {
      if (live) void load();
    });
    return () => {
      live = false;
      read.current?.abort();
      request.current?.abort();
    };
  }, [client, revealed]);
  const expandedId = active || file ? occurrence?.statementId : undefined;
  useLayoutEffect(() => {
    expandable?.(expandedId);
    return () => expandable?.(undefined);
  }, [expandedId, expandable]);
  useLayoutEffect(() => {
    const root = focus.current;
    if (root && (active || fault) && document.activeElement === document.body)
      (root.querySelector<HTMLElement>('video,iframe') ?? root).focus({ preventScroll: true });
  }, [active, fault]);

  const choices = useMemo(
    () =>
      page &&
      resolveVideo({
        reference,
        delivery: page.delivery,
        destinations: page.destinations ?? [],
        requirements: preferences,
        manual,
      }),
    [reference, page, preferences, manual],
  );

  const loading = (
    <p className="text-sm text-muted-foreground" role="status">
      {m.subject_gallery_loading({}, o)}
    </p>
  );
  const retry = (
    <Button
      ref={failedRead}
      type="button"
      variant="outline"
      className="ui-control"
      disabled={pending}
      onClick={() => void load()}
    >
      {m.subject_section_retry({}, o)}
    </Button>
  );
  const pinned = !!(reference.timelineId || preferences.sourceId);
  if (!revealed)
    return (
      <Button type="button" variant="outline" className="ui-control" onClick={() => setRevealed(true)}>
        {m.video_player_show({}, o)}
      </Button>
    );
  if (page === undefined) return screen && !pinned ? null : loading;
  if (page === null)
    return (
      <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
        {m.video_player_read_failed({}, o)}
        {retry}
      </div>
    );

  const { delivery, destinations, cursor } = page;
  if (!choices || choices.restricted)
    return screen && !pinned ? null : (
      <p role="status" className="text-sm">
        {m.video_player_withheld({}, o)}
      </p>
    );
  if (screen && !pinned && !cursor && !delivery.nextCursor && !choices.options.length) return null;
  const eligible = choices.options.filter(choices.meetsRequirements);
  if (active && !eligible.some((option) => option.key === active.option.key)) eligible.unshift(active.option);
  const selected = active?.option ?? choices.selected;
  const sourceCounts = new Map<string, number>();
  const groups = eligible.map((option) => {
    const host = option.mode === 'stream' ? 'REZICS' : option.host;
    const n = (sourceCounts.get(host) ?? 0) + 1;
    sourceCounts.set(host, n);
    return { option, host, n };
  });
  const index = groups.findIndex(({ option }) => option.key === selected?.key);
  if (index > 0) groups.unshift(...groups.splice(index, 1));

  const startIndex = offset < groups.length ? offset : 0;
  const moreChoices = startIndex + pageSize < groups.length;
  const poster =
    !active && !file && !starting && !startIndex && props.showPoster !== false && selected?.mode === 'stream'
      ? videoPoster(selected.source.posterUrl)
      : undefined;

  function failure(option: VideoOption, reason: PlaybackFault) {
    stop();
    if (reason === 'media' && fallback.current && option.mode === 'stream') {
      const equivalent = equivalentStream(option, eligible, attempted.current);
      if (equivalent) {
        fallback.current = false;
        void start(equivalent);
        return;
      }
    }
    setFault(reason);
    if (reason === 'access') {
      setPage(undefined);
      void load();
    }
  }
  async function authorizeDestination(option: Exclude<VideoOption, { mode: 'stream' }>, signal: AbortSignal) {
    const [fresh, watch] = await Promise.all([
      client.resolve(target, { signal }).catch((error) => {
        if (signal.aborted) return null;
        if (requestFault(error) !== 'access') throw error;
        failure(option, 'access');
        return null;
      }),
      client.watch(props, reader, signal).catch(() => null),
    ]);
    if (signal.aborted || !fresh) return;
    const admitted = resolveVideo({
      reference,
      delivery: fresh,
      destinations: watch ?? [],
      manual: option.key,
      requirements: preferences,
    }).selected;
    if (
      !admitted ||
      admitted.mode === 'stream' ||
      admitted.mode !== option.mode ||
      admitted.href !== option.href ||
      admitted.choice.statement !== option.choice.statement ||
      admitted.timelineId !== option.timelineId
    ) {
      failure(option, 'access');
      return;
    }
    return admitted;
  }

  async function start(option: VideoOption) {
    if (attempted.current.has(option.key) || option.mode === 'link') return;
    attempted.current.add(option.key);
    stop();
    setFault(undefined);
    setStarting(option.key);
    const controller = new AbortController();
    request.current = controller;
    const signal = controller.signal;
    const start = resumePoint(reference, option, cue.current);
    try {
      if (option.mode === 'stream') {
        const { publicationId, revision, timelineId, packageRevisionId, durationMs } = option.source;
        const playback = await client.begin({ ...target, publicationId, revision }, { signal });
        if (signal.aborted) return;
        if (
          playback.subjectId !== reference.subjectId ||
          playback.timelineId !== timelineId ||
          playback.packageRevisionId !== packageRevisionId ||
          playback.durationMs !== durationMs
        )
          return failure(option, 'access');
        setActive({ option, start, playback });
      } else {
        const admitted = await authorizeDestination(option, signal);
        if (signal.aborted || admitted?.mode !== 'youtube') return;
        setActive({ option: admitted, start });
      }
      setStarting(undefined);
    } catch (error) {
      if (signal.aborted) return;
      failure(option, requestFault(error));
    }
  }

  function mark(option: VideoOption, seconds: number) {
    if (!option.timelineId || !Number.isFinite(seconds)) return;
    const previous = cue.current;
    cue.current = { timelineId: option.timelineId, seconds };
    if (
      !previous ||
      option.timelineId !== previous.timelineId ||
      Math.floor(seconds) !== Math.floor(previous.seconds)
    ) {
      setShownCue({ timelineId: option.timelineId, seconds: Math.floor(seconds) });
    }
  }
  function filter(next: VideoRequirements) {
    stop();
    setPreferences(next);
    setOffset(0);
    setFault(undefined);
    setManual(undefined);
  }
  return (
    <div data-slot="video-playback" className="grid min-w-0 gap-3">
      {pinned && (
        <p className="text-sm font-medium">
          {preferences.sourceId
            ? m.video_player_fixed({}, o)
            : reference.packageRevisionId
              ? m.video_player_package({}, o)
              : m.video_player_cut({}, o)}
          {reference.startMs !== undefined && (
            <span dir="ltr" className="ms-2 tabular-nums">
              {videoTime(reference.startMs)}
              {reference.endMs !== undefined && ' – ' + videoTime(reference.endMs)}
            </span>
          )}
        </p>
      )}
      <div ref={focus} tabIndex={-1} className="min-w-0 empty:hidden">
        {starting && loading}
        {fault && (
          <p role="status" className="text-sm">
            {fault === 'access'
              ? m.video_player_expired({}, o)
              : fault === 'unsupported'
                ? m.video_player_unsupported({}, o)
                : m.subject_gallery_failed({}, o)}
          </p>
        )}
        <Suspense fallback={loading}>
          {active &&
            ('playback' in active ? (
              <Stream
                playback={active.playback}
                title={title}
                locale={locale}
                start={active.start}
                range={
                  reference.endMs === undefined ? undefined : { startMs: reference.startMs!, endMs: reference.endMs }
                }
                standalone={
                  standaloneHref && target.use === 'watch' && reference.endMs === undefined
                    ? {
                        href: standaloneHref,
                        realm,
                        context: props.context,
                        packageRevisionId: reference.packageRevisionId,
                        sourceId: preferences.sourceId,
                      }
                    : undefined
                }
                preferences={preferences}
                onPosition={(time) => mark(active.option, time)}
                onFault={(reason) => failure(active.option, reason)}
              />
            ) : (
              <YouTubePlayer
                source={active.option.provider}
                title={title}
                loading={m.subject_gallery_loading({}, o)}
                seconds={active.start}
                end={reference.endMs === undefined ? undefined : reference.endMs / 1000}
                onPosition={(time) => mark(active.option, time)}
                onFailure={() => failure(active.option, 'media')}
              />
            ))}
          {file && (
            <LocalVideo
              file={file}
              title={title}
              onFault={() => {
                stop();
                setFault('media');
              }}
            />
          )}
        </Suspense>
      </div>
      {destinations === null && (
        <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
          {m.video_player_links_failed({}, o)}
          {retry}
        </div>
      )}
      {!eligible.length && !file && destinations !== null && (
        <p role="status" className="text-sm text-muted-foreground">
          {choices.options.length || cursor || delivery.nextCursor
            ? m.video_player_no_match({}, o)
            : pinned
              ? m.video_player_cut_missing({}, o)
              : m.subject_gallery_no_playback({}, o)}
        </p>
      )}
      {!!groups.length && (
        <ul
          key={String(cursor) + ':' + startIndex}
          className={
            'min-w-0 divide-y overflow-y-auto overscroll-contain ' +
            (poster ? 'max-h-[max(85dvh,32rem)]' : 'max-h-[min(50dvh,24rem)]')
          }
        >
          {groups.slice(startIndex, startIndex + pageSize).map(({ option, host, n }) => (
            <li className="min-w-0 py-2 first:pt-0 last:pb-0" key={option.key}>
              <SourceAction
                option={option}
                locale={locale}
                primary={!file && !active && selected === option}
                poster={selected === option ? poster : undefined}
                posterRetry={
                  poster &&
                  selected === option && (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      disabled={pending}
                      onClick={(event) => {
                        retryingPoster.current = event.currentTarget.closest('li');
                        void load(cursor);
                      }}
                    >
                      {m.video_player_poster_retry({}, o)}
                    </Button>
                  )
                }
                active={active?.option.key === option.key}
                retry={!!fault && manual === option.key}
                ordinal={(sourceCounts.get(host) ?? 0) > 1 ? ' · ' + n : ''}
                resume={resumePoint(reference, option, shownCue)}
                different={!!shownCue && shownCue.timelineId !== option.timelineId}
                correction={props.correction}
                authorize={authorizeDestination}
                pin={
                  standaloneHref && !preferences.sourceId
                    ? videoHref(
                        standaloneHref,
                        reference,
                        option.mode === 'stream' ? option.source.publicationId : option.choice.statement,
                      )
                    : undefined
                }
                play={() => {
                  if (option.key === starting) return;
                  setOffset(0);
                  attempted.current.clear();
                  fallback.current = !manual && option === choices.selected && !preferences.sourceId;
                  setManual(option.key);
                  void start(option);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {(cursor || delivery.nextCursor || startIndex > 0 || moreChoices) && (
        <div className="flex flex-wrap gap-3">
          {(cursor || startIndex > 0) && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              className="ui-control"
              onClick={() => (cursor ? void load() : setOffset(0))}
            >
              {m.video_player_first({}, o)}
            </Button>
          )}
          {(moreChoices || delivery.nextCursor) && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              className="ui-control"
              onClick={() =>
                moreChoices ? setOffset(startIndex + pageSize) : void load(delivery.nextCursor ?? undefined)
              }
            >
              {m.video_player_more({}, o)}
            </Button>
          )}
        </div>
      )}
      {!props.requirements &&
        (choices.options.length > 1 || !!preferences.audio || !!preferences.subtitles || preferences.captions) && (
          <LanguageSelection locale={locale} options={choices.options} value={preferences} onChange={filter} />
        )}
      {choices.local && !screen && (
        <DeviceChoice
          locale={locale}
          file={file}
          choose={(value) => {
            stop();
            setManual(undefined);
            setFile(value);
            setFault(undefined);
          }}
        />
      )}
      {pinned && standaloneHref && (
        <a
          className="ui-control inline-flex items-center justify-self-start text-sm text-destination underline underline-offset-4"
          href={standaloneHref}
        >
          {m.video_player_follow({}, o)}
        </a>
      )}
    </div>
  );
}

export function VideoReview({
  playback,
  title,
  locale,
  incarnation,
}: {
  playback: VideoPlayback;
  title: string;
  locale: string;
  incarnation?: unknown;
}) {
  const { visit, admitted } = useVisit(incarnation);
  const admission = useRef({ playback, visit });
  if (admission.current.playback !== playback) admission.current = { playback, visit };
  const [failed, setFailed] = useState<VideoPlayback>();
  const o = { locale: locale as never };
  if (!admitted || admission.current.visit !== visit || failed === playback)
    return <p role="status">{m.subject_gallery_failed({}, o)}</p>;
  return (
    <Suspense fallback={<p role="status">{m.subject_gallery_loading({}, o)}</p>}>
      <Stream
        key={playback.manifestUrl}
        playback={playback}
        title={title}
        locale={locale}
        start={0}
        onFault={() => setFailed(playback)}
      />
    </Suspense>
  );
}
