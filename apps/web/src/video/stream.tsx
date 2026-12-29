import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { videoLanguageKey, type VideoPlayback } from '@rezics/definitions/video';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { VideoPositionControls } from '../library/video-positions';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import { connectStream, playbackBase, type Controls, type PlaybackFault } from './engine';
import { momentReference, videoHref, videoParameters, videoTime } from './links';
import {
  matchesAudio,
  matchingTracks,
  selectedTracks,
  subtitleIndex,
  type SelectedTracks,
  type VideoRequirements,
} from './resolve';

type Props = {
  playback: VideoPlayback;
  title: string;
  locale: string;
  start: number;
  range?: { startMs: number; endMs: number } | undefined;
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

const frame = 'aspect-[auto_16/9] max-h-[65dvh] w-full rounded-xl bg-black object-contain';

function Moments({
  playback,
  video,
  locale,
  standalone,
}: Pick<Props, 'playback' | 'locale' | 'standalone'> & { video: HTMLVideoElement }) {
  const { subjectId, durationMs, chapters, previews } = playback;
  const cite = standalone?.context === PAGE_GLOBAL_CONTEXT && !standalone.realm;
  const o = { locale: locale as never };
  const sheet = previews[0];
  const [moment, setMoment] = useState<number>();
  const [missing, setMissing] = useState(false);
  const position = () => Math.max(0, Math.min(durationMs - 1, Math.round(video.currentTime * 1000)));
  const seek = (ms: number) => {
    video.currentTime = ms / 1000;
  };
  const max = durationMs - 1;
  const preview =
    moment === undefined || !sheet || missing
      ? undefined
      : sheet.baseUrl +
        't' +
        sheet.trackId +
        '-' +
        Math.min(sheet.count, Math.floor(moment / sheet.intervalMs) + 1) +
        '.jpg';
  const reference = momentReference(playback, moment, standalone?.packageRevisionId, standalone?.sourceId);
  const query = videoParameters(reference);
  query.set('source', subjectId);
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2 text-sm">
      {chapters && chapters.length > 0 && (
        <details className="min-w-0 open:basis-full">
          <summary className="ui-control cursor-pointer py-2 font-medium">{m.video_player_chapters({}, o)}</summary>
          <ol className="max-h-64 overflow-y-auto overscroll-contain">
            {chapters.map(({ title, startMs }) => (
              <li key={startMs}>
                <button
                  className="ui-control flex w-full items-baseline gap-3 py-2 text-start hover:underline"
                  type="button"
                  onClick={() => seek(startMs)}
                >
                  <span dir="ltr" className="text-muted-foreground tabular-nums">
                    {videoTime(startMs)}
                  </span>
                  <bdi className="min-w-0 wrap-anywhere">{title}</bdi>
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}
      {(sheet || standalone) && (
        <details
          className="min-w-0 open:basis-full"
          onToggle={(event) => {
            setMoment(event.currentTarget.open ? position() : undefined);
          }}
        >
          <summary className="ui-control cursor-pointer py-2 font-medium">
            {cite
              ? m.video_player_share({}, o)
              : standalone
                ? m.video_player_share_only({}, o)
                : m.video_player_preview({}, o)}
          </summary>
          {moment !== undefined && (
            <div className="grid min-w-0 gap-3 py-1">
              {preview && (
                <img
                  src={preview}
                  alt=""
                  className="max-h-36 max-w-full rounded-lg object-contain"
                  onError={() => setMissing(true)}
                />
              )}
              <label className="flex min-w-0 items-center gap-3">
                <span dir="ltr" className="tabular-nums">
                  {videoTime(moment)}
                </span>
                <input
                  type="range"
                  aria-label={m.asset_media_position({}, o)}
                  className="h-10 min-w-0 grow cursor-pointer"
                  min={0}
                  max={max}
                  step={1}
                  value={moment}
                  aria-valuetext={videoTime(moment)}
                  onChange={(event) => setMoment(event.currentTarget.valueAsNumber)}
                />
              </label>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Button type="button" variant="outline" className="ui-control" onClick={() => seek(moment)}>
                  {m.video_player_jump({}, o)}
                </Button>
                {standalone && (
                  <>
                    <CopyLink
                      key={moment}
                      href={videoHref(standalone.href, reference)}
                      label={m.video_player_copy({ time: videoTime(moment) }, o)}
                    />
                    {cite && (
                      <a
                        className="ui-control inline-flex items-center px-2 text-destination underline underline-offset-4"
                        href={'/' + locale + '/cite?' + query}
                      >
                        {m.video_player_cite({}, o)}
                      </a>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </details>
      )}
    </div>
  );
}

function showing(video: HTMLVideoElement) {
  return Array.from(video.querySelectorAll('track')).findIndex((element) => element.track.mode === 'showing');
}

function selectText(video: HTMLVideoElement, index: number) {
  video.querySelectorAll('track').forEach((element, i) => {
    element.track.mode = index === i ? 'showing' : 'disabled';
  });
}

function TrackControls({
  controls,
  video,
  preferences,
  locale,
  playback,
}: Pick<Props, 'preferences' | 'locale' | 'playback'> & { video: HTMLVideoElement; controls: Controls | undefined }) {
  const o = { locale: locale as never };
  const [quality, setQuality] = useState('-1');
  const [subtitle, setSubtitle] = useState('-1');
  const audioChosen = useRef(false);
  const subtitlesChosen = useRef(false);
  function change(index: number) {
    selectText(video, index);
    setSubtitle(String(index));
  }
  useEffect(() => {
    const changed = () => setSubtitle(String(showing(video)));
    changed();
    video.textTracks.addEventListener('change', changed);
    return () => video.textTracks.removeEventListener('change', changed);
  }, [video]);
  useEffect(() => {
    if (!audioChosen.current && preferences?.audio && controls?.audio.length) {
      const preferred = videoLanguageKey(preferences.audio);
      const index = controls.audio.findIndex((track) => preferred && videoLanguageKey(track.language) === preferred);
      if (index >= 0) {
        audioChosen.current = true;
        if (index !== controls.audioIndex) controls.setAudio(index);
      }
    }
    if (!subtitlesChosen.current && (preferences?.subtitles || preferences?.captions)) {
      subtitlesChosen.current = true;
      const preferred = videoLanguageKey(preferences.subtitles);
      change(
        playback.subtitles.findIndex(
          ({ language, captions }) =>
            (!preferences.subtitles || (preferred && videoLanguageKey(language) === preferred)) &&
            (!preferences.captions || captions),
        ),
      );
    }
  }, [controls, preferences, playback]);
  const { levels, audio } = controls ?? { levels: [], audio: [] };
  if (levels.length < 2 && audio.length < 2 && !playback.subtitles.length) return null;
  return (
    <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-end gap-3">
      {controls && levels.length > 1 && (
        <ChoiceField
          label={m.video_player_quality({}, o)}
          value={quality}
          items={[
            { value: '-1', label: m.video_player_auto({}, o) },
            ...levels.map((label, i) => ({ value: String(i), label })),
          ]}
          onValueChange={(value) => {
            setQuality(value);
            controls.setLevel(Number(value));
          }}
        />
      )}
      {controls && audio.length > 1 && (
        <ChoiceField
          wrap
          label={m.video_player_audio({}, o)}
          value={String(controls.audioIndex)}
          items={[
            ...(controls.audioIndex < 0 ? [{ value: '-1', label: m.video_player_auto({}, o), disabled: true }] : []),
            ...audio.map(({ name, language }, i) => ({
              value: String(i),
              label: [name, language].filter(Boolean).join(' · ') || String(i + 1),
            })),
          ]}
          onValueChange={(value) => controls.setAudio(Number(value))}
        />
      )}
      {!!playback.subtitles.length && (
        <ChoiceField
          wrap
          label={m.video_player_subtitles({}, o)}
          value={subtitle}
          items={[
            { value: '-1', label: m.video_player_off({}, o) },
            ...playback.subtitles.map(({ label, language, captions }, i) => ({
              value: String(i),
              label: [label || language, captions && m.video_player_captions({}, o)].filter(Boolean).join(' · '),
            })),
          ]}
          onValueChange={(value) => change(Number(value))}
        />
      )}
    </div>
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
  const [manualPlay, setManualPlay] = useState(false);
  const callbacks = useRef(props);
  callbacks.current = props;
  const id = useId();
  const valid = !!playbackBase(playback);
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
    const hidden = () => {
      if (document.hidden) element.pause();
    };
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
      if (document.hidden) return setManualPlay(true);
      void element.play().catch(() => {
        if (live && element.paused) setManualPlay(true);
      });
    };
    const metadata = () => {
      loaded = true;
      // Native audio tracks are announced by the engine on this same event.
      queueMicrotask(ready);
    };
    element.addEventListener('loadedmetadata', metadata, { once: true });
    document.addEventListener('visibilitychange', hidden);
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
      document.removeEventListener('visibilitychange', hidden);
      element.removeEventListener('loadedmetadata', metadata);
      disconnect();
    };
  }, [playback, start, valid, restore]);
  if (!valid) return null;
  return (
    <div data-slot="video-stream" className="grid min-w-0 gap-3">
      <video
        ref={ref}
        controls
        playsInline
        preload="metadata"
        className={frame}
        aria-label={title}
        id={id}
        poster={playback.posterUrl}
        onPlay={(event) => {
          setManualPlay(false);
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
      </video>
      {!video && (
        <p role="status" className="text-sm">
          {m.subject_gallery_loading({}, o)}
        </p>
      )}
      {manualPlay && (
        <Button
          type="button"
          className="ui-control justify-self-start"
          aria-controls={id}
          onClick={() => void video?.play().catch(() => props.onFault('media', null))}
        >
          {m.asset_media_play({}, o)}
        </Button>
      )}
      {video && (
        <TrackControls
          controls={controls}
          playback={playback}
          preferences={restore ? undefined : preferences}
          video={video}
          locale={locale}
        />
      )}
      {captionError && (
        <p role="status" className="text-sm">
          {m.video_player_caption_failed({}, o)}
        </p>
      )}
      {playback.credit && (
        <p className="text-sm text-muted-foreground wrap-anywhere">
          <bdi>{playback.credit}</bdi>
        </p>
      )}
      {video && !range && <Moments playback={playback} video={video} locale={locale} standalone={standalone} />}
      {video && standalone && (
        <VideoPositionControls
          target={{
            subjectId: playback.subjectId,
            timelineId: playback.timelineId,
            durationTicks: playback.durationMs,
            ticksPerSecond: 1000,
            realmId: standalone.realm,
          }}
          title={title}
          position={() => (video.readyState ? video.currentTime : null)}
          seek={(seconds) => {
            video.currentTime = seconds;
          }}
        />
      )}
    </div>
  );
}

export function LocalVideo({ file, title, onFault }: { file: File; title: string; onFault: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const video = ref.current!;
    const url = URL.createObjectURL(file);
    const hidden = () => {
      if (document.hidden) video.pause();
    };
    document.addEventListener('visibilitychange', hidden);
    video.src = url;
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    <video ref={ref} className={frame} controls playsInline preload="metadata" aria-label={title} onError={onFault} />
  );
}
