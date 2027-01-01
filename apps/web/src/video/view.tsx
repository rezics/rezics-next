import type { VideoPlayback, VideoRequest, VideoResolution } from '@rezics/definitions/video';
import { YouTubePlayer } from '@rezics/ui/gallery';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, GalleryHorizontal, MonitorPlay } from 'lucide-react';
import { lazy, type ReactNode, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor } from '../search/visited-pages';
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
import { usePlayback, WatchSlot } from './session';
import { WatchNavigation, useWatchNavigation } from './watch-navigation';
import { SourcePicker } from './source-picker';
import { videoPoster, type PlaybackFault } from './engine';

const Stream = lazy(async () => ({ default: (await import('./stream')).Stream }));
const Moments = lazy(async () => ({ default: (await import('./stream')).Moments }));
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
      <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden @max-[32rem]/caption:gap-1 [&_[data-slot=content-action-trigger]]:rounded-full [&_[data-slot=content-action-trigger]]:bg-muted">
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
      {view.description}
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
  const dock = usePlayback();
  const watch = props.watch && target.use === 'watch' && !screen && reference.endMs === undefined && dock;
  const owner = JSON.stringify([target, locale, selection.spoilerLevel, props.requirements]);
  const work = watch && watch.current?.owner === owner ? watch.current : undefined;
  const [inline, setInline] = useState<Player>();
  const active = work ?? inline;
  const [starting, setStarting] = useState<string>();
  const [file, setFile] = useState<File>();
  const [fault, setFault] = useState<PlaybackFault>();
  const [manual, setManual] = useState<string | undefined>(work?.option.key);
  const [preferences, setPreferences] = useState<VideoRequirements>(work?.preferences ?? props.requirements ?? {});
  const read = useRef<AbortController | null>(null);
  const retryCursor = useRef<string | undefined>(undefined);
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
    if (work) dock?.close(work.host);
    setStarting(undefined);
    setInline(undefined);
    setFile(undefined);
  }

  // A publication chosen on a later page may be absent from the new first page.
  // Verify that exact publication with one targeted read before reattaching.
  async function canReturn(delivery: VideoResolution, signal: AbortSignal) {
    if (!work) return true;
    const { publicationId, revision, packageRevisionId, timelineId } = work.option.source;
    const same = (result: VideoResolution) =>
      !result.blocked &&
      result.sources.some(
        (source) =>
          source.subjectId === reference.subjectId &&
          source.publicationId === publicationId &&
          source.revision === revision &&
          source.packageRevisionId === packageRevisionId &&
          source.timelineId === timelineId,
      );
    if (same(delivery)) return true;
    if (!delivery.nextCursor || selection.reference.sourceId) return false;
    return same(
      (await readPage(client, { ...selection, reference: { ...selection.reference, sourceId: publicationId } }, signal))
        .delivery,
    );
  }

  async function load(cursor?: string) {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    const signal = controller.signal;
    setPending(true);
    try {
      const turn = await readSparseWindows<Admission>({
        cursor: cursor ?? null,
        signal,
        read: (position, signal) => {
          retryCursor.current = position ?? undefined;
          return readPage(client, selection, signal, retryCursor.current);
        },
        next: ({ delivery }) => {
          if (active || file || delivery.blocked) return null;
          const result = resolveVideo({ reference, delivery, requirements: preferences });
          return !result.restricted && !result.options.some(result.meetsRequirements) ? delivery.nextCursor : null;
        },
      });
      if (signal.aborted) return;
      const next = turn.value;
      if (next.delivery.nextCursor && seenCursor(turn.history, next.delivery.nextCursor)) {
        next.cycle = true;
        next.delivery = { ...next.delivery, nextCursor: null };
      }
      const provider = active?.option;
      const withdrawn =
        next.delivery.blocked ||
        (!cursor && provider?.mode === 'youtube' && !sameDestination(provider, next.delivery)) ||
        (!cursor && work && !(await canReturn(next.delivery, signal)));
      if (signal.aborted) return;
      if (withdrawn) stop();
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
      onClick={() => void load(retryCursor.current)}
    >
      {m.subject_section_retry({}, o)}
    </Button>
  );
  const sourceId = reference.sourceId ?? preferences.sourceId;
  const pinned = !!(reference.timelineId || sourceId);
  const eligible = choices?.options.filter(choices.meetsRequirements) ?? [];
  const selected = active?.option ?? choices?.selected ?? eligible[0];
  // A second chapter choice can arrive during admission or while the media is still loading.
  const pendingSeek = useRef<{ key: string; seconds: number } | undefined>(undefined);
  const video = work?.video;
  useLayoutEffect(() => {
    const pending = pendingSeek.current;
    if (!pending) return;
    if (pending.key !== selected?.key || fault) pendingSeek.current = undefined;
    else if (video) {
      video.currentTime = pending.seconds;
      pendingSeek.current = undefined;
    }
  }, [video, selected?.key, fault]);
  const stage =
    watch &&
    revealed &&
    page &&
    !choices?.restricted &&
    (file ? 'local' : selected?.mode === 'stream' || active?.option.mode === 'youtube' ? selected?.key : undefined);
  const navigation = useWatchNavigation(
    stage && props.description
      ? {
          key: owner + stage,
          stage: focus,
          source: !file && selected?.mode === 'stream' ? selected.source : undefined,
          images: props.showPoster !== false,
          video: work?.video,
          start: work?.start ?? (selected ? resumePoint(reference, selected, shownCue) : 0),
          playback: work?.playback,
          failed: !!fault,
          prepare(seconds) {
            if (file || selected?.mode !== 'stream') return;
            if (work || starting) {
              if (seconds !== undefined) pendingSeek.current = { key: selected.key, seconds };
              return;
            }
            attempted.current.clear();
            void start(selected, undefined, false, preferences, seconds);
          },
        }
      : undefined,
  );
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
  const empty = !pinned && !cursor && !delivery.nextCursor && !choices.options.length;
  if (screen && empty) return null;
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

  async function start(
    option: VideoOption,
    restore?: SelectedTracks,
    autoplay = true,
    filters = preferences,
    seek?: number,
  ) {
    if (attempted.current.has(option.key) || option.mode === 'link') return;
    attempted.current.add(option.key);
    stop();
    setFault(undefined);
    setStarting(option.key);
    const controller = new AbortController();
    request.current = controller;
    const signal = controller.signal;
    const start = seek ?? resumePoint(reference, option, cue.current);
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
        if (watch)
          watch.open({ owner, option, start, playback, restore, preferences: filters, title, locale, autoplay });
        else setInline({ option, start, playback, restore });
      } else {
        const admitted = await authorizeDestination(option, signal);
        if (signal.aborted || admitted?.mode !== 'youtube') return;
        if (dock?.current) dock.close(dock.current.host);
        setInline({ option: admitted, start });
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
    void start(option, undefined, true, filters);
  }
  const standalone =
    standaloneHref && target.use === 'watch' && reference.endMs === undefined
      ? {
          href: standaloneHref,
          realm,
          context: props.context,
          packageRevisionId: reference.packageRevisionId,
          sourceId,
        }
      : undefined;
  const provider = file ? m.asset_media_local({}, o) : selected ? providerName(selected) : m.subject_sources({}, o);
  const label = m.document_video_choose({}, o);
  const renderCaption = (actions?: ReactNode, credit?: string) => (
    <VideoCaption caption={props.caption} captionAction={props.captionAction} credit={credit}>
      {canChoose && (
        <Button
          type="button"
          ref={trigger}
          variant="ghost"
          className="ui-control h-10 max-w-full gap-2 rounded-full bg-muted px-3.5 @max-[32rem]/caption:gap-1 @max-[32rem]/caption:px-2"
          aria-haspopup="dialog"
          aria-expanded={choosing}
          title={provider + ' · ' + label}
          onClick={() => setChoosing(true)}
        >
          <MonitorPlay className="size-4" aria-hidden />
          <bdi className="max-w-40 truncate @max-[32rem]/caption:sr-only">{provider}</bdi>
          <span className="sr-only">{label}</span>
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
      <div
        ref={focus}
        data-slot="video-activation"
        tabIndex={-1}
        className={props.caption && empty && !file ? 'grid min-w-0 gap-4 pt-3 sm:pt-0' : 'grid min-w-0 gap-4'}
      >
        {fault && (
          <p role="status" className="text-sm">
            {fault === 'access'
              ? m.video_player_expired({}, o)
              : fault === 'unsupported'
                ? m.video_player_unsupported({}, o)
                : m.video_player_load_failed({}, o)}
          </p>
        )}
        {page.cycle && (
          <div role="status">
            <p>{m.search_window_repeated({}, o)}</p>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={pending}
              onClick={() => void load()}
            >
              {m.av_first_page({}, o)}
            </Button>
          </div>
        )}
        {!active &&
          !file &&
          (selected ? (
            <SourceStage
              key={selected.key}
              option={selected}
              reference={reference}
              locale={locale}
              retry={!!fault}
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
            <p
              role="status"
              className={
                props.caption && empty ? 'order-last text-sm text-muted-foreground' : 'text-sm text-muted-foreground'
              }
            >
              {choices.options.length || cursor || delivery.nextCursor
                ? m.video_player_no_match({}, o)
                : pinned
                  ? m.video_player_cut_missing({}, o)
                  : m.subject_gallery_no_playback({}, o)}
            </p>
          ))}
        {work && (
          <>
            <WatchSlot
              work={work}
              navigation={navigation?.panel}
              onPosition={(time) => mark(work.option, time)}
              onFault={(reason, tracks) => failure(work.option, reason, tracks)}
            />
            <Suspense fallback={renderCaption()}>
              {renderCaption(
                work.video && standalone && (
                  <Moments
                    playback={work.playback}
                    video={work.video}
                    locale={locale}
                    title={title}
                    standalone={standalone}
                  />
                ),
                work.playback.credit,
              )}
            </Suspense>
          </>
        )}
        <Suspense
          fallback={
            <>
              {loading}
              {inline && 'playback' in inline && renderCaption()}
            </>
          }
        >
          {inline &&
            ('playback' in inline ? (
              <Stream
                key={inline.playback.manifestUrl}
                playback={inline.playback}
                restore={inline.restore}
                title={title}
                locale={locale}
                start={inline.start}
                onExpand={onExpand}
                expanded={expanded}
                renderCaption={renderCaption}
                range={
                  reference.endMs === undefined ? undefined : { startMs: reference.startMs!, endMs: reference.endMs }
                }
                standalone={standalone}
                preferences={preferences}
                onPosition={(time) => mark(inline.option, time)}
                onFault={(reason, tracks) => failure(inline.option, reason, tracks)}
              />
            ) : (
              <YouTubePlayer
                source={inline.option.provider}
                title={title}
                loading={m.subject_gallery_loading({}, o)}
                seconds={inline.start}
                end={reference.endMs === undefined ? undefined : reference.endMs / 1000}
                onPosition={(time) => mark(inline.option, time)}
                onFailure={() => failure(inline.option, 'media')}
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
        <WatchNavigation value={navigation} description={props.description} locale={locale} />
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
