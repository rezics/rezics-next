import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { VideoPlayback } from '@rezics/definitions/video';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Slider } from '@rezics/ui/shadcn/slider';
import { Button } from '@rezics/ui/shadcn/button';
import { Video } from '@videojs/react/video';
import { Share2 } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { VideoPositionControls } from '../library/video-positions';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import { imageUrl } from '../media/cover-src';
import { connectStream, playbackBase, type Controls, type PlaybackFault } from './engine';
import { momentReference, videoHref, videoParameters, videoTime } from './links';
import { usePictureInPicture } from './pip';
import { PlayerFrame, type Expansion } from './player/frame';
import { selectText, showing } from './player/settings';
import { previewUrl, type Clip } from './player/timeline';
import {
  matchesAudio,
  matchingTracks,
  selectedTracks,
  subtitleIndex,
  type SelectedTracks,
  type VideoRequirements,
} from './resolve';

type Props = Expansion & {
  watch?: boolean;
  mini?: boolean;
  onMini?: (() => void) | undefined;
  autoplay?: boolean;
  onReady?: (video: HTMLVideoElement) => void;
  playback: VideoPlayback;
  title: string;
  locale: string;
  start: number;
  range?: Clip | undefined;
  renderCaption?: ((actions?: ReactNode, credit?: string) => ReactNode) | undefined;
  standalone?:
    | {
        href: string;
        context: string;
        realm?: string | undefined;
        packageRevisionId?: string | undefined;
        sourceId?: string | undefined;
      }
    | undefined;
  preferences?: VideoRequirements | undefined;
  restore?: SelectedTracks | undefined;
  onFault: (reason: PlaybackFault, tracks?: SelectedTracks | null) => void;
  onPosition?: ((seconds: number) => void) | undefined;
};

export function Moments({
  playback,
  video,
  locale,
  standalone,
  title,
}: Pick<Props, 'playback' | 'locale' | 'title'> & {
  video: HTMLVideoElement;
  standalone: NonNullable<Props['standalone']>;
}) {
  const { subjectId, durationMs } = playback;
  const cite = standalone.context === PAGE_GLOBAL_CONTEXT && !standalone.realm;
  const o = { locale: locale as never };
  const label = cite ? m.video_player_share({}, o) : m.video_player_share_only({}, o);
  const [moment, setMoment] = useState(0);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const max = durationMs - 1;
  const preview = open && !missing && previewUrl(playback, moment);
  const reference = momentReference(playback, moment, standalone.packageRevisionId, standalone.sourceId);
  const query = videoParameters(reference);
  query.set('source', subjectId);
  return (
    <>
      <VideoPositionControls
        target={{
          subjectId,
          timelineId: playback.timelineId,
          durationTicks: durationMs,
          ticksPerSecond: 1000,
          realmId: standalone.realm,
        }}
        title={title}
        position={() => (video.readyState ? video.currentTime : null)}
        seek={(seconds) => {
          video.currentTime = seconds;
        }}
      />
      <Button
        type="button"
        ref={trigger}
        variant="ghost"
        size="icon-lg"
        className="ui-control rounded-full bg-muted"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMoment(Math.max(0, Math.min(max, Math.round(video.currentTime * 1000))));
          setOpen(true);
        }}
      >
        <Share2 aria-hidden />
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={<bdi>{title}</bdi>}
        finalFocus={() => trigger.current ?? false}
        closeLabel={m.video_player_close({}, o)}
      >
        <div className="grid min-w-0 gap-3 text-sm">
          {preview && (
            <img
              src={preview}
              alt=""
              className="max-h-36 max-w-full justify-self-center rounded-lg object-contain"
              onError={() => setMissing(true)}
            />
          )}
          <div className="flex items-center justify-between gap-2">
            <span id={id}>{m.video_player_preview({}, o)}</span>
            <span dir="ltr" className="font-medium tabular-nums">
              {videoTime(moment)}
            </span>
          </div>
          {max > 0 && (
            <Slider
              min={0}
              max={max}
              step={1}
              value={[moment]}
              thumbProps={{ 'aria-labelledby': id, 'aria-valuetext': videoTime(moment) }}
              onValueChange={(value) => setMoment(Array.isArray(value) ? (value[0] ?? 0) : value)}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <CopyLink
              key={moment}
              href={videoHref(standalone.href, reference)}
              label={m.video_player_copy({ time: videoTime(moment) }, o)}
            />
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              onClick={() => {
                video.currentTime = moment / 1000;
                setOpen(false);
              }}
            >
              {m.video_player_jump({}, o)}
            </Button>
            {cite && (
              <a
                className="ui-control inline-flex items-center px-2 text-destination underline underline-offset-4"
                href={'/' + locale + '/cite?' + query}
              >
                {m.video_player_cite({}, o)}
              </a>
            )}
          </div>
        </div>
      </ResponsiveDialog>
    </>
  );
}

/** Mount only for a requested playback or an explicitly admitted review. */
export function Stream(props: Props) {
  const { playback, title, locale, start, range, standalone, preferences, restore } = props;
  const o = { locale: locale as never };
  const ref = useRef<HTMLVideoElement>(null);
  const [video, setVideo] = useState<HTMLVideoElement>();
  const [controls, setControls] = useState<Controls>();
  const [captionError, setCaptionError] = useState(false);
  const callbacks = useRef(props);
  callbacks.current = props;
  const valid = !!playbackBase(playback);
  usePictureInPicture(props.watch ? undefined : video, false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !valid) {
      callbacks.current.onFault('access');
      return;
    }
    let live = true;
    let loaded = false;
    let started = false;
    let audioTimer: number | undefined;
    let current: Controls | undefined;
    const fail = (reason: PlaybackFault) => {
      if (!live) return;
      live = false;
      const tracks = started
        ? selectedTracks(playback, current?.audio[current.audioIndex], showing(element))
        : undefined;
      callbacks.current.onFault(reason, tracks);
    };
    const ready = () => {
      if (!live || !loaded || started) return;
      if (restore) {
        const match = matchingTracks(playback.tracks, restore);
        if (!match) return fail('media');
        const index = match.subtitles ? subtitleIndex(playback, match.subtitles) : -1;
        if (index === undefined) return fail('media');
        if (match.audio) {
          const audio = match.audio;
          if (current?.audio.length) {
            const options = current.audio.flatMap((track, i) => (matchesAudio(audio, track) ? [i] : []));
            const selected = options[0];
            if (selected === undefined || options.length !== 1) return fail('media');
            if (current.audioIndex !== selected) {
              if (audioTimer === undefined) {
                audioTimer = window.setTimeout(() => fail('media'), 5000);
                current.setAudio(selected);
              }
              return;
            }
          } else if (playback.tracks.filter((track) => track.kind === 'audio').length > 1) return fail('media');
        }
        window.clearTimeout(audioTimer);
        selectText(element, index);
      }
      started = true;
      if (start > 0) element.currentTime = start;
      setVideo(element);
      callbacks.current.onReady?.(element);
      // If user activation expired while fetching, the paused player offers its own play button.
      if (!document.hidden && callbacks.current.autoplay !== false) void element.play().catch(() => {});
    };
    const metadata = () => {
      loaded = true;
      // Native audio tracks are announced by the engine on this same event.
      queueMicrotask(ready);
    };
    element.addEventListener('loadedmetadata', metadata, { once: true });
    const disconnect = connectStream(
      element,
      playback,
      start,
      (tracks) => {
        current = tracks;
        setControls(tracks);
        if (loaded && !started) queueMicrotask(ready);
      },
      fail,
    );
    return () => {
      live = false;
      window.clearTimeout(audioTimer);
      element.removeEventListener('loadedmetadata', metadata);
      disconnect();
    };
  }, [playback, start, valid, restore]);
  if (!valid) return null;
  const actions =
    video && standalone && !range ? (
      <Moments video={video} locale={locale} standalone={standalone} playback={playback} title={title} />
    ) : null;
  return (
    <div data-slot="video-stream" className={props.watch ? 'contents' : 'grid min-w-0 gap-4'}>
      <PlayerFrame
        watch={props.watch}
        mini={props.mini}
        onMini={props.onMini}
        title={title}
        locale={locale}
        video={video}
        playback={playback}
        controls={controls}
        preferences={restore ? undefined : preferences}
        range={range}
        onExpand={props.onExpand}
        expanded={props.expanded}
      >
        <Video
          ref={ref}
          playsInline
          preload="metadata"
          aria-label={title}
          poster={playback.posterUrl && imageUrl(playback.posterUrl)}
          onPlay={(event) => {
            if (range && event.currentTarget.currentTime * 1000 >= range.endMs)
              event.currentTarget.currentTime = range.startMs / 1000;
          }}
          onSeeking={(event) => {
            const element = event.currentTarget;
            if (!range) return;
            if (element.currentTime < range.startMs / 1000) element.currentTime = range.startMs / 1000;
            if (element.currentTime > range.endMs / 1000) {
              element.pause();
              element.currentTime = range.endMs / 1000;
            }
          }}
          onTimeUpdate={(event) => {
            const element = event.currentTarget;
            if (range && element.currentTime >= range.endMs / 1000 && !element.paused) {
              element.pause();
              element.currentTime = range.endMs / 1000;
            }
            props.onPosition?.(element.ended ? 0 : element.currentTime);
          }}
        >
          {playback.subtitles.map(({ url, language, label, captions }) => (
            <track
              key={url}
              src={url}
              kind={captions ? 'captions' : 'subtitles'}
              label={label}
              srcLang={language}
              onError={(event) => {
                if (restore?.subtitles && event.currentTarget.track.mode === 'showing') props.onFault('media', null);
                else setCaptionError(true);
              }}
              onLoad={() => setCaptionError(false)}
            />
          ))}
        </Video>
      </PlayerFrame>
      {captionError && (
        <p role="status" className="text-sm">
          {m.video_player_caption_failed({}, o)}
        </p>
      )}
      {props.watch ? null : props.renderCaption ? (
        props.renderCaption(actions, playback.credit)
      ) : (
        <>
          {playback.credit && (
            <p className="text-sm text-muted-foreground wrap-anywhere">
              <bdi>{playback.credit}</bdi>
            </p>
          )}
          {actions}
        </>
      )}
    </div>
  );
}

export function LocalVideo({
  file,
  title,
  locale,
  onFault,
  onExpand,
  expanded,
}: Expansion & { file: File; title: string; locale: string; onFault: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [element, setElement] = useState<HTMLVideoElement>();
  usePictureInPicture(element, false);
  useLayoutEffect(() => {
    const video = ref.current!;
    const url = URL.createObjectURL(file);
    video.src = url;
    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    <PlayerFrame video={element} title={title} locale={locale} onExpand={onExpand} expanded={expanded}>
      <Video
        ref={ref}
        playsInline
        preload="metadata"
        aria-label={title}
        onError={onFault}
        onLoadedMetadata={(event) => setElement(event.currentTarget)}
      />
    </PlayerFrame>
  );
}
