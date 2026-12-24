'use client';

import { ExternalLink, Play } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../shadcn/button';
import { MediaPlaybackControls, type PlaybackLabels } from './media-playback-controls';
import { mountYouTube, type VideoStatus, type YouTubePlayback } from './gallery-youtube';
import { cn } from '../utils';
import { galleryVideoAddresses, parseGalleryVideo, type GalleryVideoSource } from './gallery-video';

export type GalleryVideoMessages = PlaybackLabels & {
  loadingVideo: string;
  videoUnavailable: string;
  retry: string;
  watchOnYouTube: string;
  watchOnSource: (host: string) => string;
};

function WatchLink({ url, label }: { url: string; label: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="ui-control-sm inline-flex items-center gap-1.5 rounded-md px-2 text-sm text-current hover:bg-current/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      {label}
      <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
    </a>
  );
}

function externalAddress(href: string) {
  try {
    const url = new URL(href);
    return parseGalleryVideo(url)?.provider === 'external' ? url : undefined;
  } catch {
    return undefined;
  }
}

type VideoLayout = {
  cue?: { seconds: number };
  stage?: boolean;
  credit?: ReactNode;
};

function VideoFrame({
  stage,
  credit,
  state,
  children,
  watch,
  controls,
}: VideoLayout & {
  state: VideoStatus | 'external';
  controls?: ReactNode;
  children: ReactNode;
  watch?: ReactNode;
}) {
  return (
    <div
      data-slot="gallery-video"
      data-state={state}
      className={cn('min-w-0', stage && 'flex size-full min-h-0 flex-col')}
    >
      <div
        className={cn(
          'relative grid min-h-[200px] min-w-0 place-items-center overflow-auto',
          state === 'external' || state === 'failed' ? 'bg-muted' : 'bg-black text-white',
          stage ? 'flex-1' : 'aspect-video w-full',
        )}
      >
        {children}
      </div>
      {controls ?? (state === 'loading' && <div aria-hidden className="h-11 shrink-0 bg-black" />)}
      {(watch || credit) && (
        <div className={stage ? 'flex min-w-0 shrink-0 items-center gap-2' : 'mt-2 space-y-2'}>
          {watch}
          {credit && (
            <p
              className={cn(
                'min-w-0 text-muted-foreground wrap-anywhere',
                stage ? 'max-h-10 flex-1 overflow-auto text-end text-xs' : 'text-sm',
              )}
            >
              {credit}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function GalleryVideoPlayer({
  source,
  title,
  messages,
  ...layout
}: VideoLayout & {
  source: GalleryVideoSource;
  title: string;
  messages: GalleryVideoMessages;
}) {
  if (source.provider === 'youtube')
    return <YouTubePlayer key={source.id} source={source} title={title} messages={messages} {...layout} />;

  const external = externalAddress(source.href);
  return (
    <VideoFrame state="external" {...layout}>
      {external ? (
        <div className="flex min-w-0 items-center gap-2 p-3">
          <Play aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          <WatchLink url={external.href} label={messages.watchOnSource(external.hostname)} />
        </div>
      ) : (
        <p role="status">{messages.videoUnavailable}</p>
      )}
    </VideoFrame>
  );
}

function YouTubePlayer({
  source,
  cue,
  title,
  messages,
  ...layout
}: VideoLayout & {
  source: Extract<GalleryVideoSource, { provider: 'youtube' }>;
  title: string;
  messages: GalleryVideoMessages;
}) {
  const [state, setState] = useState<VideoStatus>('loading');
  const [player, setPlayer] = useState<YouTubePlayback>();
  const [revision, setRevision] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const addresses = galleryVideoAddresses(source, typeof window === 'undefined' ? undefined : window.location.origin);
  const src = addresses?.embed;
  const failed = state === 'failed';

  useLayoutEffect(() => {
    const host = container.current;
    if (failed || !src || !host) return;
    setState('loading');
    setPlayer(undefined);
    return mountYouTube(
      host,
      src,
      title,
      cue,
      (status, playback) => {
        if (status === 'failed')
          restoreFocus.current = !!host.closest('[data-slot="gallery-video"]')?.contains(document.activeElement);
        setPlayer(playback);
        setState(status);
      },
      () => setRevision((value) => value + 1),
    );
  }, [src, title, cue, failed]);

  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const target = failed ? action.current : container.current?.querySelector('iframe');
    if (document.activeElement === document.body) target?.focus({ preventScroll: true });
  }, [failed]);

  if (!addresses) {
    return (
      <VideoFrame state="failed" {...layout}>
        <p role="status">{messages.videoUnavailable}</p>
      </VideoFrame>
    );
  }

  return (
    <VideoFrame
      {...layout}
      state={state}
      controls={
        state === 'ready' && player ? (
          <MediaPlaybackControls player={player} labels={messages} revision={revision} />
        ) : null
      }
      watch={<WatchLink url={addresses.watch} label={messages.watchOnYouTube} />}
    >
      {failed ? (
        <div className="flex flex-col items-center gap-2 p-2 text-center">
          <p role="status" className="text-sm text-muted-foreground">
            {messages.videoUnavailable}
          </p>
          <Button
            ref={action}
            type="button"
            variant="outline"
            className="ui-control bg-background"
            onClick={() => {
              restoreFocus.current = document.activeElement === action.current;
              setState('loading');
            }}
          >
            {messages.retry}
          </Button>
        </div>
      ) : (
        <>
          {state === 'loading' && (
            <p role="status" className="text-sm text-white/80">
              {messages.loadingVideo}
            </p>
          )}
          <div ref={container} className="absolute inset-0" />
        </>
      )}
    </VideoFrame>
  );
}
