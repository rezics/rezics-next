import type {
  VideoClient,
  VideoOccurrence,
  VideoPostOccurrence,
  VideoReference,
  VideoTarget,
} from '@rezics/definitions/video';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ExternalLink, Play, X } from 'lucide-react';
import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { videoClient } from './client';
import { CopyLink } from '../media/copy-link';
import { watchAction, type VideoOption, type VideoRequirements } from './resolve';
import { videoTime } from './links';

export type ViewProps = {
  reference: VideoReference;
  title: string;
  context: string;
  locale: string;
  realm?: string | undefined;
  showPoster?: boolean | undefined;
  incarnation?: unknown;
  spoilerLevel?: number | undefined;
  embed?: boolean | undefined;
  conceal?: boolean | undefined;
  screen?: boolean | undefined;
  requirements?: VideoRequirements | undefined;
  expandable?: ((id: string | undefined) => void) | undefined;
  standaloneHref?: string | undefined;
  correction?: ((statement: string) => ReactNode) | undefined;
} & (
  | { occurrence?: VideoOccurrence | undefined; post?: never }
  | { occurrence?: never; post?: VideoPostOccurrence | undefined }
);

export type VideoReader = Pick<VideoClient, 'resolve' | 'begin' | 'appearances'>;
export const VideoReaderContext = createContext<VideoReader>(videoClient);

export function playbackTarget({
  reference,
  context,
  realm,
  occurrence,
  post,
  embed,
  requirements,
}: ViewProps): VideoTarget {
  return {
    reference:
      requirements?.sourceId && !post && !reference.sourceId
        ? { ...reference, sourceId: requirements.sourceId }
        : reference,
    context,
    ...(realm && { realmId: realm }),
    ...(occurrence && { occurrence }),
    ...(post && { post }),
    use: occurrence || post || embed ? 'embed' : 'watch',
  };
}

type External = Exclude<VideoOption, { mode: 'stream' }>;
type Authorize = (option: External, signal: AbortSignal) => Promise<External | undefined>;

/** A confirmed link is the only outbound navigation. A read, including its failure, never opens a provider. */
function Outbound({
  option,
  reference,
  ordinal,
  locale,
  primary,
  authorize,
}: {
  option: External;
  reference: VideoReference;
  ordinal: string;
  locale: string;
  primary: boolean;
  authorize: Authorize;
}) {
  const [state, setState] = useState<'idle' | 'checking' | 'failed' | 'ready'>('idle');
  const request = useRef<AbortController | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const o = { locale: locale as never };
  useLayoutEffect(() => {
    const retire = () => {
      request.current?.abort();
      setState('idle');
    };
    const hidden = () => {
      if (document.hidden) retire();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      request.current?.abort();
    };
  }, []);
  useLayoutEffect(() => {
    if (state === 'ready' && document.activeElement === document.body) link.current?.focus({ preventScroll: true });
  }, [state]);
  const style = primary
    ? buttonVariants() + ' ui-control max-w-full whitespace-normal wrap-anywhere'
    : 'ui-control inline-flex min-w-0 items-center gap-1.5 text-start text-destination wrap-anywhere hover:underline';
  async function check() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState('checking');
    try {
      const fresh = await authorize(option, controller.signal);
      if (!controller.signal.aborted) setState(fresh ? 'ready' : 'failed');
    } catch {
      if (!controller.signal.aborted) setState('failed');
    }
  }
  if (state === 'ready') {
    const destination = watchAction(reference, option);
    return (
      <span className="grid min-w-0 gap-1">
        <a
          ref={link}
          href={destination.href}
          target="_blank"
          rel="noopener noreferrer"
          className={style}
          onClick={() => window.setTimeout(() => setState('idle'), 0)}
          onAuxClick={() => window.setTimeout(() => setState('idle'), 0)}
          onBlur={() => setState('idle')}
        >
          {option.mode === 'youtube'
            ? m.subject_gallery_watch_youtube({}, o)
            : m.subject_gallery_watch_source({ host: option.host }, o)}
          {ordinal}
          {destination.seconds !== undefined &&
            ' · ' + m.video_player_approx({ time: videoTime(destination.seconds * 1000) }, o)}
          <ExternalLink aria-hidden className="size-4 shrink-0" />
        </a>
        {destination.openEnded && (
          <span className="text-sm text-muted-foreground" role="status">
            {m.video_player_external_end({}, o)}
          </span>
        )}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        className={style}
        aria-busy={state === 'checking'}
        aria-disabled={state === 'checking'}
        onClick={() => {
          if (state !== 'checking') void check();
        }}
      >
        {m.video_player_check({ host: option.host }, o)}
        {ordinal}
        <ExternalLink aria-hidden className="size-4 shrink-0" />
      </button>
      {state === 'failed' && (
        <span role="status" className="text-sm">
          {m.video_player_read_failed({}, o)}
        </span>
      )}
    </>
  );
}

export function SourceAction({
  option,
  reference,
  locale,
  active,
  primary,
  play,
  correction,
  ordinal,
  resume,
  different,
  retry,
  poster,
  posterRetry,
  pin,
  authorize,
}: Pick<ViewProps, 'locale' | 'correction' | 'reference'> & {
  option: VideoOption;
  authorize: Authorize;
  active: boolean;
  retry: boolean;
  poster: string | undefined;
  posterRetry: ReactNode;
  pin: string | undefined;
  primary: boolean;
  play: () => void;
  ordinal: string;
  resume: number;
  different: boolean;
}) {
  const o = { locale: locale as never };
  const hosted = option.mode === 'stream';
  const source = hosted ? option.source : undefined;
  const [failedPoster, setFailedPoster] = useState<typeof source>();
  const audio = option.audio.join(', ');
  const subtitles = option.subtitles.join(', ');
  const label = hosted ? option.source.label : option.choice.edition;
  const provider = hosted ? 'REZICS' : option.host;
  const metadata = [
    label,
    !hosted && option.choice.official && m.video_player_official({}, o),
    hosted && videoTime(option.source.durationMs),
    !active && audio && m.video_player_audio({}, o) + ' · ' + audio,
    !active && subtitles && m.video_player_subtitles({}, o) + ' · ' + subtitles,
    !active && different && m.video_player_other_cut({}, o),
    !active && hosted && resume > 0 && m.video_player_resume({ time: videoTime(Math.floor(resume * 1000)) }, o),
  ].filter(Boolean);
  const caption = (
    <>
      <Play className="size-4 shrink-0 fill-current" aria-hidden />
      {retry && m.subject_section_retry({}, o) + ' · '}
      {hosted ? m.video_player_play({}, o) : m.video_player_youtube({}, o)}
      {ordinal}
      {option.mode === 'youtube' &&
        resume > 0 &&
        ' · ' + m.video_player_approx({ time: videoTime(Math.floor(resume) * 1000) }, o)}
    </>
  );
  return (
    <div className="grid min-w-0 gap-1 text-sm" data-slot="video-choice">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        {active ? (
          <strong className="font-medium">
            {provider}
            {ordinal}
          </strong>
        ) : poster && source !== failedPoster ? (
          <button
            type="button"
            className="relative grid w-full cursor-pointer place-items-center overflow-hidden rounded-xl bg-black"
            onClick={play}
          >
            <img
              className="aspect-[auto_16/9] max-h-[65dvh] w-full object-contain"
              src={poster}
              decoding="async"
              alt=""
              onError={() => setFailedPoster(source)}
            />
            <span className={buttonVariants() + ' ui-control absolute max-w-full whitespace-normal shadow-lg'}>
              {caption}
            </span>
          </button>
        ) : (
          option.mode !== 'link' && (
            <Button
              type="button"
              variant={primary ? 'default' : 'outline'}
              className="ui-control max-w-full whitespace-normal"
              onClick={play}
            >
              {caption}
            </Button>
          )
        )}
        {!hosted && (
          <Outbound
            key={JSON.stringify([option.choice.statement, option.timelineId, active])}
            option={option}
            reference={reference}
            ordinal={ordinal}
            locale={locale}
            primary={option.mode === 'link' && primary}
            authorize={authorize}
          />
        )}
        {poster && source === failedPoster && posterRetry}
        {pin && <CopyLink key={pin} href={pin} label={m.video_player_copy_source({}, o) + ordinal} />}
        {!hosted && correction?.(option.choice.statement)}
      </div>
      {metadata.length > 0 && (
        <p className="text-muted-foreground wrap-anywhere">
          <bdi>{metadata.join(' · ')}</bdi>
        </p>
      )}
    </div>
  );
}

export function LanguageSelection({
  locale,
  options,
  value,
  onChange,
}: {
  locale: string;
  options: VideoOption[];
  value: VideoRequirements;
  onChange: (next: VideoRequirements) => void;
}) {
  const o = { locale: locale as never };
  const languages = (field: 'audio' | 'subtitles') => {
    const values = new Set(options.flatMap((item) => item[field]));
    const selected = value[field];
    if (selected) values.add(selected);
    return [...values];
  };
  const audio = languages('audio');
  const subtitles = languages('subtitles');
  if (!audio.length && !subtitles.length && !value.audio && !value.subtitles && !value.captions) return null;
  const choices = (labels: string[]) => [
    { value: '', label: m.video_player_any({}, o) },
    ...labels.map((label) => ({ value: label, label })),
  ];
  return (
    <details className="min-w-0">
      <summary className="ui-control cursor-pointer py-2 text-sm font-medium">
        {m.video_player_languages({}, o)}
      </summary>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-end gap-3 py-1">
        {!!audio.length && (
          <ChoiceField
            label={m.video_player_audio({}, o)}
            items={choices(audio)}
            value={value.audio ?? ''}
            onValueChange={(audio) => onChange({ ...value, audio })}
          />
        )}
        {!!subtitles.length && (
          <ChoiceField
            label={m.video_player_subtitles({}, o)}
            items={choices(subtitles)}
            value={value.subtitles ?? ''}
            onValueChange={(subtitles) => onChange({ ...value, subtitles })}
          />
        )}
        {(value.captions || options.some((item) => item.captions.length > 0)) && (
          <label className="ui-control flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!value.captions}
              onChange={(event) => onChange({ ...value, captions: event.currentTarget.checked })}
            />
            {m.video_player_captions({}, o)}
          </label>
        )}
      </div>
    </details>
  );
}

export function DeviceChoice({
  locale,
  file,
  choose,
}: {
  locale: string;
  file: File | undefined;
  choose: (value?: File) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!file && field.current) field.current.value = '';
  }, [file]);
  const o = { locale: locale as never };
  return (
    <details className="min-w-0 text-sm">
      <summary className="ui-control cursor-pointer py-2 font-medium">{m.subject_gallery_local({}, o)}</summary>
      <p className="mb-2 max-w-prose text-muted-foreground">{m.subject_gallery_local_notice({}, o)}</p>
      <div className="flex min-w-0 items-center gap-1">
        <input
          ref={field}
          type="file"
          accept="video/*"
          aria-label={m.subject_gallery_local({}, o)}
          className="min-h-10 w-full min-w-0 file:me-2 file:min-h-10 file:cursor-pointer file:rounded-md file:bg-muted file:px-3"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) choose(file);
          }}
        />
        {file && (
          <Button
            type="button"
            variant="ghost"
            className="size-11"
            aria-label={m.subject_gallery_remove({}, o)}
            onClick={() => {
              if (field.current) {
                field.current.value = '';
                field.current.focus();
              }
              choose();
            }}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>
    </details>
  );
}
