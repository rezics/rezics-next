import type {
  VideoClient,
  VideoOccurrence,
  VideoPostOccurrence,
  VideoReference,
  VideoRequest,
  VideoResolution,
  VideoTarget,
} from '@rezics/definitions/video';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Menu } from '@rezics/ui/menu';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  Check,
  ChevronRight,
  Ellipsis,
  ExternalLink,
  FolderOpen,
  MonitorPlay,
  Play,
  SlidersHorizontal,
  SquarePlay,
  X,
} from 'lucide-react';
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
  watch?: boolean | undefined;
  screen?: boolean | undefined;
  requirements?: VideoRequirements | undefined;
  caption?: ReactNode;
  description?: ReactNode;
  captionAction?: ReactNode;
  onExpand?: (() => void) | undefined;
  expanded?: boolean | undefined;
  standaloneHref?: string | undefined;
  correction?: ((statement: string) => ReactNode) | undefined;
} & (
  | { occurrence?: VideoOccurrence | undefined; post?: never }
  | { occurrence?: never; post?: VideoPostOccurrence | undefined }
);

export type VideoReader = Pick<VideoClient, 'resolve' | 'begin' | 'appearances'> &
  Partial<Pick<VideoClient, 'summaries'>>;
export const VideoReaderContext = createContext<VideoReader>(videoClient);

export type Admission = { delivery: VideoResolution; cursor?: string; cycle?: boolean };

export async function readPage(
  client: VideoReader,
  selection: VideoRequest['resolve'],
  signal: AbortSignal,
  cursor?: string,
): Promise<Admission> {
  const delivery = await client.resolve({ ...selection, ...(cursor && { cursor }) }, { signal });
  if (!Array.isArray(delivery.sources) || !Array.isArray(delivery.watch) || typeof delivery.blocked !== 'boolean')
    throw new Error('Invalid video resolution');
  return { delivery, ...(cursor && { cursor }) };
}

export function accessChanged(error: unknown) {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
  return typeof status === 'number' && [401, 403, 404, 409, 410].includes(status);
}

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

const row =
  'ui-control flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-current:bg-muted';

function SourceLabel({
  label,
  icon,
  metadata,
  current,
}: {
  label: ReactNode;
  icon: ReactNode;
  metadata?: ReactNode;
  current?: boolean;
}) {
  return (
    <>
      {icon}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium wrap-anywhere">{label}</span>
        {metadata && (
          <span className="text-xs leading-relaxed text-muted-foreground wrap-anywhere">
            <bdi>{metadata}</bdi>
          </span>
        )}
      </span>
      {current ? (
        <Check aria-hidden className="size-4 shrink-0" />
      ) : (
        <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      )}
    </>
  );
}

/** A confirmed link is the only outbound navigation. A read, including its failure, never opens a provider. */
export function Outbound({
  option,
  reference,
  ordinal,
  locale,
  primary,
  metadata,
  authorize,
  changed,
  refreshPage,
}: {
  option: External;
  reference: VideoReference;
  ordinal: string;
  locale: string;
  primary: boolean;
  metadata?: string;
  authorize: Authorize;
  changed?: boolean;
  /** Picker links already belong to the freshly admitted source page. */
  refreshPage?: () => void;
}) {
  const [state, setState] = useState<'idle' | 'checking' | 'failed' | 'ready' | 'changed'>(
    changed ? 'changed' : 'idle',
  );
  const handoff = useRef(false);
  const request = useRef<AbortController | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const o = { locale: locale as never };
  useLayoutEffect(() => {
    const retire = () => {
      handoff.current = false;
      request.current?.abort();
      setState((value) => (value === 'failed' || value === 'changed' ? value : 'idle'));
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
    if (state !== 'ready' || !handoff.current) return;
    handoff.current = false;
    if (document.activeElement === document.body) link.current?.focus({ preventScroll: true });
  }, [state]);
  const style =
    metadata !== undefined
      ? row
      : primary
        ? buttonVariants() + ' ui-control max-w-full whitespace-normal wrap-anywhere'
        : 'ui-control inline-flex min-w-0 items-center gap-1.5 text-start text-destination wrap-anywhere hover:underline';
  const label = (text: string) =>
    metadata !== undefined ? (
      <SourceLabel label={text} metadata={metadata} icon={<ExternalLink aria-hidden className="size-5 shrink-0" />} />
    ) : (
      <>
        {text}
        <ExternalLink aria-hidden className="size-4 shrink-0" />
      </>
    );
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
  useVisibleRead(option.key, !refreshPage && state === 'idle' ? 0 : null, () => void check());
  function consumed() {
    if (refreshPage) refreshPage();
    else setState('idle');
  }
  if (refreshPage || state === 'ready') {
    const destination = watchAction(reference, option);
    return (
      <span className="grid min-w-0 gap-1">
        <a
          ref={link}
          href={destination.href}
          target="_blank"
          rel="noopener noreferrer"
          className={style}
          onClick={() => window.setTimeout(consumed, 0)}
          onAuxClick={() => window.setTimeout(consumed, 0)}
        >
          {label(
            (option.mode === 'youtube'
              ? m.subject_gallery_watch_youtube({}, o)
              : m.subject_gallery_watch_source({ host: option.host }, o)) +
              ordinal +
              (destination.seconds === undefined
                ? ''
                : ' · ' + m.video_player_approx({ time: videoTime(destination.seconds * 1000) }, o)),
          )}
        </a>
        {destination.openEnded && (
          <span className="text-sm text-muted-foreground" role="status">
            {m.video_player_external_end({}, o)}
          </span>
        )}
      </span>
    );
  }
  if (state === 'idle' || (state === 'checking' && !handoff.current))
    return <span role="status">{m.candidate_loading({}, o)}</span>;
  return (
    <>
      <button
        type="button"
        className={style}
        aria-busy={state === 'checking'}
        aria-disabled={state === 'checking'}
        onClick={(event) => {
          if (state !== 'checking') {
            handoff.current = event.detail === 0 && event.currentTarget === document.activeElement;
            void check();
          }
        }}
      >
        {label(m.video_player_check({ host: option.host }, o) + ordinal)}
      </button>
      {state === 'failed' && (
        <span role="status" className="text-sm">
          {m.video_player_read_failed({}, o)}
        </span>
      )}
    </>
  );
}

type ChoiceProps = Pick<ViewProps, 'locale' | 'reference'> & {
  option: VideoOption;
  authorize: Authorize;
  retry: boolean;
  play: () => void;
  resume: number;
};

export function providerName(option: VideoOption) {
  return option.mode === 'stream' ? 'REZICS' : option.host;
}

function playLabel({ locale, option, retry, resume }: ChoiceProps) {
  const o = { locale: locale as never };
  const time = videoTime(Math.floor(resume) * 1000);
  return [
    retry && m.subject_section_retry({}, o),
    option.mode === 'stream' ? m.video_player_play({}, o) : m.video_player_youtube({}, o),
    resume > 0 && (option.mode === 'youtube' ? m.video_player_approx({ time }, o) : m.video_player_resume({ time }, o)),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Only a hosted, admitted poster may be fetched before the viewer acts. */
export function SourceStage(
  props: ChoiceProps & {
    poster: string | undefined;
    posterRetry: ReactNode;
    busy: boolean;
  },
) {
  const { option, reference, locale, play, authorize, poster, posterRetry, busy, retry, resume } = props;
  const [failedPoster, setFailedPoster] = useState<typeof option>();
  const o = { locale: locale as never };
  if (option.mode !== 'stream') {
    return (
      <div
        data-slot="video-choice"
        className="grid min-w-0 justify-items-start gap-2 rounded-xl bg-muted p-4 text-sm sm:p-6"
      >
        <p className="font-medium wrap-anywhere">
          {[option.host, option.choice.edition, option.choice.official && m.video_player_official({}, o)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          {option.mode === 'youtube' && (
            <Button type="button" className="ui-control max-w-full whitespace-normal" onClick={play} disabled={busy}>
              <Play className="size-4 fill-current" aria-hidden />
              {playLabel(props)}
            </Button>
          )}
          <Outbound
            option={option}
            reference={reference}
            ordinal=""
            locale={locale}
            primary={option.mode === 'link'}
            changed={retry}
            authorize={authorize}
          />
        </div>
      </div>
    );
  }
  const image = poster && failedPoster !== option;
  return (
    <div data-slot="video-choice" className="min-w-0">
      <button
        type="button"
        data-slot="video-cover"
        className="group relative grid aspect-video max-h-[75dvh] w-full cursor-pointer place-items-center overflow-hidden rounded-xl bg-radial from-neutral-800 to-neutral-950 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-busy={busy}
        aria-disabled={busy}
        onClick={play}
      >
        {image && (
          <img
            className="absolute inset-0 size-full object-cover"
            src={poster}
            decoding="async"
            alt=""
            onError={() => setFailedPoster(option)}
          />
        )}
        <span className="relative flex flex-col items-center gap-2 text-sm">
          <span className="grid size-14 place-items-center rounded-full bg-black/60 ring-1 ring-white/25 backdrop-blur-sm transition-colors group-hover:bg-black/80 sm:size-[4.5rem]">
            <Play className="ms-1 size-6 fill-current sm:size-8" aria-hidden />
          </span>
          <span className={busy || retry || resume > 0 ? 'rounded-md bg-black/70 px-2 py-1' : 'sr-only'}>
            {busy ? m.subject_gallery_loading({}, o) : playLabel(props)}
          </span>
        </span>
        <span
          dir="ltr"
          className="absolute end-3 bottom-3 rounded-md bg-black/75 px-2 py-1 text-xs font-medium tabular-nums"
        >
          {videoTime(option.source.durationMs)}
        </span>
      </button>
      {poster && failedPoster === option && posterRetry}
    </div>
  );
}

export function SourceAction(
  props: ChoiceProps &
    Pick<ViewProps, 'correction'> & {
      active: boolean;
      refreshPage: () => void;
      selected: boolean;
      pin: string | undefined;
      ordinal: string;
      different: boolean;
    },
) {
  const { option, reference, locale, active, selected, play, correction, ordinal, different, pin, authorize } = props;
  const o = { locale: locale as never };
  const hosted = option.mode === 'stream';
  const provider = providerName(option) + ordinal;
  const metadata = [
    hosted ? option.source.label : option.choice.edition,
    !hosted && option.choice.official && m.video_player_official({}, o),
    hosted && videoTime(option.source.durationMs),
    option.audio.length && m.video_player_audio({}, o) + ' · ' + option.audio.join(', '),
    option.subtitles.length && m.video_player_subtitles({}, o) + ' · ' + option.subtitles.join(', '),
    !active && different && m.video_player_other_cut({}, o),
  ]
    .filter(Boolean)
    .join(' · ');
  const label = active || (hosted && !props.resume && !props.retry) ? provider : playLabel(props) + ordinal;
  return (
    <div className="flex min-w-0 items-center gap-1" data-slot="video-choice">
      <div className="min-w-0 flex-1">
        {option.mode === 'link' ? (
          <Outbound
            option={option}
            reference={reference}
            ordinal={ordinal}
            locale={locale}
            primary
            metadata={metadata}
            authorize={authorize}
            refreshPage={props.refreshPage}
          />
        ) : (
          <button
            type="button"
            className={row}
            aria-current={selected || undefined}
            aria-disabled={active || undefined}
            aria-description={!active && label === provider ? playLabel(props) : undefined}
            onClick={active ? undefined : play}
          >
            <SourceLabel
              icon={
                hosted ? (
                  <MonitorPlay className="size-5 shrink-0" aria-hidden />
                ) : (
                  <SquarePlay className="size-5 shrink-0" aria-hidden />
                )
              }
              label={label}
              metadata={metadata}
              current={selected}
            />
          </button>
        )}
      </div>
      {(pin || option.mode === 'youtube' || (!hosted && correction)) && (
        <Menu
          title={provider}
          closeOnNavigation
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="ui-control"
              aria-label={m.report_more({}, o) + ' · ' + provider}
            >
              <Ellipsis aria-hidden />
            </Button>
          }
          content={
            <div className="grid min-w-0 gap-2 text-sm">
              {option.mode === 'youtube' && (
                <Outbound
                  option={option}
                  reference={reference}
                  ordinal={ordinal}
                  locale={locale}
                  primary={false}
                  authorize={authorize}
                  refreshPage={props.refreshPage}
                />
              )}
              {pin && <CopyLink key={pin} href={pin} label={m.video_player_copy_source({}, o) + ordinal} />}
              {!hosted && correction?.(option.choice.statement)}
            </div>
          }
        />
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
  const label = m.video_player_languages({}, o);
  const status = [value.audio, value.subtitles, value.captions && m.video_player_captions({}, o)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Menu
      title={label}
      trigger={
        <Button
          type="button"
          variant="ghost"
          className="ui-control h-auto max-w-full justify-start gap-2 px-3 text-start text-sm whitespace-normal"
        >
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden />
          {label}
          {status && <span className="text-muted-foreground">{status}</span>}
        </Button>
      }
      content={
        <div className="grid min-w-0 gap-3">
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
              <Checkbox checked={!!value.captions} onCheckedChange={(captions) => onChange({ ...value, captions })} />
              {m.video_player_captions({}, o)}
            </label>
          )}
        </div>
      }
    />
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
  const o = { locale: locale as never };
  return (
    <div className="flex min-w-0 items-center gap-1">
      <input
        ref={field}
        type="file"
        accept="video/*"
        hidden
        onChange={(event) => {
          const chosen = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (chosen) choose(chosen);
        }}
      />
      <button type="button" className={row} aria-current={!!file || undefined} onClick={() => field.current?.click()}>
        <SourceLabel
          icon={<FolderOpen aria-hidden className="size-5 shrink-0" />}
          label={m.subject_gallery_local({}, o)}
          metadata={m.subject_gallery_local_notice({}, o)}
          current={!!file}
        />
      </button>
      {file && (
        <Button
          type="button"
          variant="ghost"
          className="size-11"
          aria-label={m.subject_gallery_remove({}, o)}
          onClick={() => choose()}
        >
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}
