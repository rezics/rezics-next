import type { VideoPlayback, VideoRequest, VideoResolution } from '@rezics/definitions/video';
import { YouTubePlayer } from '@rezics/ui/gallery';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, GalleryHorizontal, MonitorPlay } from 'lucide-react';
import { lazy, type ReactNode, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { videoTime } from './links';
import {
  equivalentStream,
  resolveVideo,
  resumePoint,
  type VideoOption,
  type SelectedTracks,
  type VideoRequirements,
} from './resolve';
import {
  accessChanged,
  Outbound,
  providerName,
  readPage,
  type Admission,
  playbackTarget,
  SourceStage,
  VideoReaderContext,
  type ViewProps,
} from './sources';
import { SourcePicker } from './source-picker';
import { videoPoster, type PlaybackFault } from './engine';

const Stream = lazy(async () => ({ default: (await import('./stream')).Stream }));
const LocalVideo = lazy(async () => ({ default: (await import('./stream')).LocalVideo }));
type Player =
  | { option: Extract<VideoOption, { mode: 'youtube' }>; start: number }
  | {
      option: Extract<VideoOption, { mode: 'stream' }>;
      start: number;
      playback: VideoPlayback;
      restore?: SelectedTracks | undefined;
    };
type Cue = { timelineId: string; seconds: number };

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
    checking: session.state === 'unknown',
    admitted: !suspended && (session.state === 'signed-out' || session.state === 'signed-in'),
  };
}

export function VideoCaption({
  caption,
  captionAction,
  credit,
  children,
}: Pick<ViewProps, 'caption' | 'captionAction'> & { credit?: string | undefined; children?: ReactNode }) {
  if (!caption && !captionAction && !credit && !children) return null;
  return (
    <div data-slot="video-caption" className="flex min-w-0 flex-wrap items-start justify-between gap-x-5 gap-y-3">
      {(caption || credit) && (
        <div className="grid min-w-0 flex-1 basis-72 gap-1">
          {caption}
          {credit && (
            <p className="text-sm text-muted-foreground wrap-anywhere">
              <bdi>{credit}</bdi>
            </p>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden [&_[data-slot=content-action-trigger]]:rounded-full [&_[data-slot=content-action-trigger]]:bg-muted">
        {children}
        {captionAction}
      </div>
    </div>
  );
}

function Status({ view, children }: { view: ViewProps; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-3 [&>button]:justify-self-start">
      {children}
      <VideoCaption caption={view.caption} captionAction={view.captionAction} />
    </div>
  );
}

export function VideoView(props: ViewProps) {
  const { visit, admitted, checking } = useVisit(props.incarnation);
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
      <Status view={props}>
        <p role="status">
          {checking
            ? m.subject_gallery_loading({}, { locale: locale as never })
            : m.own_media_container_unavailable({}, { locale: locale as never })}
        </p>
      </Status>
    );
  return <Viewer key={key} {...props} />;
}

function Viewer(props: ViewProps) {
  const { title, locale, reference, screen, onExpand, expanded, standaloneHref, realm } = props;
  const o = { locale: locale as never };
  const client = useContext(VideoReaderContext);
  const target = playbackTarget(props);
  const selection: VideoRequest['resolve'] = {
    ...target,
    spoilerLevel: props.spoilerLevel === 1 || props.spoilerLevel === 2 ? props.spoilerLevel : 0,
  };
  const [revealed, setRevealed] = useState(!props.conceal);
  const [page, setPage] = useState<Admission | null>();
  const [pending, setPending] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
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
      const next = await readPage(client, selection, signal, cursor);
      if (signal.aborted) return;
      const provider = active?.option;
      if (
        next.delivery.blocked ||
        (!cursor && provider?.mode === 'youtube' && !sameDestination(provider, next.delivery))
      )
        stop();
      setPage(next);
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
  useLayoutEffect(() => {
    const root = focus.current;
    if (root && (active || file || fault) && document.activeElement === document.body)
      (root.querySelector<HTMLElement>('[data-slot="video-player"],iframe') ?? root).focus({ preventScroll: true });
  }, [active, file, fault]);

  const choices = useMemo(
    () =>
      page &&
      resolveVideo({
        reference,
        delivery: page.delivery,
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
  const sourceId = reference.sourceId ?? preferences.sourceId;
  const pinned = !!(reference.timelineId || sourceId);
  if (!revealed)
    return (
      <Status view={props}>
        <Button type="button" variant="outline" className="ui-control" onClick={() => setRevealed(true)}>
          {m.video_player_show({}, o)}
        </Button>
      </Status>
    );
  if (page === undefined) return screen && !pinned ? null : <Status view={props}>{loading}</Status>;
  if (page === null)
    return (
      <Status view={props}>
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          {m.video_player_read_failed({}, o)}
          {retry}
        </div>
      </Status>
    );

  const { delivery, cursor } = page;
  if (!choices || choices.restricted)
    return screen && !pinned ? null : (
      <Status view={props}>
        <p role="status" className="text-sm">
          {m.video_player_withheld({}, o)}
        </p>
      </Status>
    );
  if (screen && !pinned && !cursor && !delivery.nextCursor && !choices.options.length) return null;
  const eligible = choices.options.filter(choices.meetsRequirements);
  const selected = active?.option ?? choices.selected ?? eligible[0];
  const canChoose = !!(
    cursor ||
    delivery.nextCursor ||
    eligible.length > 1 ||
    (choices.local && !screen) ||
    (!props.requirements && (preferences.audio || preferences.subtitles || preferences.captions)) ||
    (selected && ((standaloneHref && !sourceId) || (selected.mode !== 'stream' && props.correction)))
  );
  const poster =
    props.showPoster !== false && selected?.mode === 'stream' ? videoPoster(selected.source.posterUrl) : undefined;

  function failure(option: VideoOption, reason: PlaybackFault, tracks?: SelectedTracks | null) {
    stop();
    if (reason === 'media' && fallback.current && option.mode === 'stream') {
      const equivalent = equivalentStream(option, eligible, attempted.current, tracks);
      if (equivalent) {
        fallback.current = false;
        void start(equivalent, tracks ?? undefined);
        return;
      }
    }
    setFault(reason);
    if (reason === 'access') {
      setChoosing(false);
      setPage(undefined);
      void load();
    }
  }
  function sameDestination(option: Exclude<VideoOption, { mode: 'stream' }>, delivery: VideoResolution) {
    const admitted = resolveVideo({
      reference,
      delivery,
      manual: option.key,
      requirements: { ...props.requirements, sourceId: option.choice.statement },
    }).selected;
    if (
      admitted &&
      admitted.mode !== 'stream' &&
      admitted.mode === option.mode &&
      admitted.href === option.href &&
      admitted.timelineId === option.timelineId
    )
      return admitted;
  }

  async function authorizeDestination(option: Exclude<VideoOption, { mode: 'stream' }>, signal: AbortSignal) {
    try {
      const fresh = await client.resolve(selection, { signal });
      if (signal.aborted) return;
      const admitted = sameDestination(option, fresh);
      if (admitted) return admitted;
    } catch (error) {
      if (signal.aborted) return;
      if (!accessChanged(error)) throw error;
    }
    failure(option, 'access');
  }

  async function start(option: VideoOption, restore?: SelectedTracks) {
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
        setActive({ option, start, playback, restore });
      } else {
        const admitted = await authorizeDestination(option, signal);
        if (signal.aborted || admitted?.mode !== 'youtube') return;
        setActive({ option: admitted, start });
      }
      setStarting(undefined);
    } catch (error) {
      if (signal.aborted) return;
      failure(option, accessChanged(error) ? 'access' : 'media');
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
  function play(option: VideoOption, next: Admission, filters: VideoRequirements) {
    if (option.key === starting) return;
    setChoosing(false);
    setPage(next);
    setPreferences(filters);
    attempted.current.clear();
    fallback.current = !manual && option.key === choices?.selected?.key && !sourceId;
    setManual(option.key);
    void start(option);
  }
  const provider = file ? m.asset_media_local({}, o) : selected ? providerName(selected) : m.subject_sources({}, o);
  const label = m.document_video_choose({}, o);
  const renderCaption = (actions?: ReactNode, credit?: string) => (
    <VideoCaption caption={props.caption} captionAction={props.captionAction} credit={credit}>
      {canChoose && (
        <Button
          type="button"
          ref={trigger}
          variant="ghost"
          className="ui-control h-10 max-w-full gap-2 rounded-full bg-muted px-3.5"
          aria-haspopup="dialog"
          aria-expanded={choosing}
          aria-label={label}
          title={label}
          onClick={() => setChoosing(true)}
        >
          <MonitorPlay className="size-4" aria-hidden />
          <bdi className="max-w-40 truncate">{provider}</bdi>
          <ChevronDown className="size-4" aria-hidden />
        </Button>
      )}
      {actions}
      {!canChoose && active?.option.mode === 'youtube' && (
        <Outbound
          option={active.option}
          reference={reference}
          ordinal=""
          locale={locale}
          primary={false}
          authorize={authorizeDestination}
        />
      )}
      {active?.option.mode === 'youtube' && onExpand && (
        <Button
          type="button"
          size="icon-lg"
          variant="ghost"
          className="ui-control rounded-full bg-muted"
          aria-label={expanded ? m.video_player_exit_theater({}, o) : m.subject_gallery_expand({}, o)}
          onClick={onExpand}
        >
          <GalleryHorizontal aria-hidden />
        </Button>
      )}
    </VideoCaption>
  );
  return (
    <div data-slot="video-playback" className="grid min-w-0 gap-3">
      {pinned && (
        <div className="flex flex-wrap items-center gap-x-4 text-sm font-medium">
          <span>
            {sourceId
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
          </span>
          {standaloneHref && (
            <a
              className="ui-control inline-flex items-center text-destination underline underline-offset-4"
              href={standaloneHref}
            >
              {m.video_player_follow({}, o)}
            </a>
          )}
        </div>
      )}
      <div ref={focus} data-slot="video-activation" tabIndex={-1} className="grid min-w-0 gap-4">
        {fault && (
          <p role="status" className="text-sm">
            {fault === 'access'
              ? m.video_player_expired({}, o)
              : fault === 'unsupported'
                ? m.video_player_unsupported({}, o)
                : m.subject_gallery_failed({}, o)}
          </p>
        )}
        {!active &&
          !file &&
          (selected ? (
            <SourceStage
              key={selected.key}
              option={selected}
              reference={reference}
              locale={locale}
              retry={!!fault && manual === selected.key}
              busy={!!starting}
              poster={poster}
              posterRetry={
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control mt-2"
                  disabled={pending}
                  onClick={() => {
                    retryingPoster.current = focus.current;
                    void load(cursor);
                  }}
                >
                  {m.video_player_poster_retry({}, o)}
                </Button>
              }
              resume={resumePoint(reference, selected, shownCue)}
              authorize={authorizeDestination}
              play={() => play(selected, page, preferences)}
            />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {choices.options.length || cursor || delivery.nextCursor
                ? m.video_player_no_match({}, o)
                : pinned
                  ? m.video_player_cut_missing({}, o)
                  : m.subject_gallery_no_playback({}, o)}
            </p>
          ))}
        <Suspense
          fallback={
            <>
              {loading}
              {active && 'playback' in active && renderCaption()}
            </>
          }
        >
          {active &&
            ('playback' in active ? (
              <Stream
                key={active.playback.manifestUrl}
                playback={active.playback}
                restore={active.restore}
                title={title}
                locale={locale}
                start={active.start}
                onExpand={onExpand}
                expanded={expanded}
                renderCaption={renderCaption}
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
                        sourceId,
                      }
                    : undefined
                }
                preferences={preferences}
                onPosition={(time) => mark(active.option, time)}
                onFault={(reason, tracks) => failure(active.option, reason, tracks)}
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
              locale={locale}
              onExpand={onExpand}
              expanded={expanded}
              title={title}
              onFault={() => {
                stop();
                setFault('media');
              }}
            />
          )}
        </Suspense>
        {(!active || !('playback' in active)) && renderCaption()}
      </div>
      {canChoose && (
        <ResponsiveDialog
          open={choosing}
          onOpenChange={setChoosing}
          title={label}
          description={null}
          closeLabel={m.conversation_close({}, o)}
          finalFocus={() => trigger.current ?? focus.current ?? false}
        >
          {choosing && (
            <SourcePicker
              selection={selection}
              initial={page}
              preferences={preferences}
              selected={selected}
              active={!!active}
              failed={!!fault}
              file={file}
              cue={shownCue}
              authorize={authorizeDestination}
              reference={reference}
              locale={locale}
              standaloneHref={standaloneHref}
              correction={props.correction}
              requirements={props.requirements}
              screen={screen}
              withdrawn={() => {
                stop();
                setChoosing(false);
                setPage(undefined);
                setFault('access');
                void load();
              }}
              play={play}
              choose={(value) => {
                stop();
                setChoosing(false);
                setManual(undefined);
                setPreferences(props.requirements ?? {});
                setFile(value);
                setFault(undefined);
              }}
            />
          )}
        </ResponsiveDialog>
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
