'use client';

import { ExternalLink, Play } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '../shadcn/button';
import { cn } from '../utils';
import { galleryVideoAddresses, parseGalleryVideo, youtubeEmbedOrigin, type GalleryVideoSource } from './gallery-video';

export type GalleryVideoMessages = {
  loadingVideo: string;
  videoUnavailable: string;
  retry: string;
  watchOnYouTube: string;
  watchOnSource: (host: string) => string;
};

type PlayerState = 'loading' | 'ready' | 'failed';
const noSubscription = () => () => {};
const startupDeadline = 12_000;

function WatchLink({ url, label }: { url: string; label: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="ui-control-sm inline-flex items-center gap-1.5 rounded-md px-2 text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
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
  stage?: boolean;
  credit?: ReactNode;
};

function VideoFrame({
  stage,
  credit,
  state,
  children,
  watch,
}: VideoLayout & {
  state: PlayerState | 'external';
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
          'relative grid min-w-0 place-items-center overflow-auto rounded-lg bg-muted',
          stage ? 'min-h-0 flex-1' : 'aspect-video min-h-[200px]',
        )}
      >
        {children}
      </div>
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
    return <YouTubePlayer source={source} title={title} messages={messages} {...layout} />;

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
  title,
  messages,
  ...layout
}: VideoLayout & {
  source: Extract<GalleryVideoSource, { provider: 'youtube' }>;
  title: string;
  messages: GalleryVideoMessages;
}) {
  const [state, setState] = useState<PlayerState>('loading');
  // Wait for the embedding origin so hydration never requests a second, unbound player.
  const origin = useSyncExternalStore<string | undefined>(
    noSubscription,
    () => window.location.origin,
    () => undefined,
  );
  const frame = useRef<HTMLIFrameElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const fail = useCallback(() => {
    restoreFocus.current = document.activeElement === frame.current;
    setState('failed');
  }, []);
  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const target = state === 'failed' ? action.current : frame.current;
    if (document.activeElement === document.body) target?.focus({ preventScroll: true });
  }, [state]);

  const addresses = galleryVideoAddresses(source, origin);
  const active = !!origin && !!addresses && state !== 'failed';

  useEffect(() => {
    if (!active) return;
    const player = frame.current?.contentWindow;
    if (!player) return;
    const send = (message: object) => player.postMessage(JSON.stringify(message), youtubeEmbedOrigin);
    // Keep the provider script in its own frame. Listen only to the selected player's window.
    const subscribe = () => {
      send({ event: 'listening' });
      send({ event: 'command', func: 'addEventListener', args: ['onError'] });
    };
    const stopProbing = () => {
      window.clearInterval(probe);
      window.clearTimeout(deadline);
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== player || event.origin !== youtubeEmbedOrigin) return;
      if (typeof event.data !== 'string' || event.data.length > 65_536) return;
      try {
        const message: unknown = JSON.parse(event.data);
        if (!message || typeof message !== 'object') return;
        const name = Reflect.get(message, 'event');
        if (name === 'onReady' || name === 'initialDelivery') {
          stopProbing();
          setState((previous) => (previous === 'loading' ? 'ready' : previous));
        } else if (name === 'onError') {
          stopProbing();
          fail();
        }
      } catch {
        // Ignore messages outside the player protocol.
      }
    };
    const blocked = (event: SecurityPolicyViolationEvent) => {
      if (
        event.effectiveDirective === 'frame-src' &&
        (event.blockedURI === youtubeEmbedOrigin || event.blockedURI.startsWith(`${youtubeEmbedOrigin}/`))
      )
        fail();
    };
    window.addEventListener('message', receive);
    window.addEventListener('securitypolicyviolation', blocked);
    const probe = window.setInterval(subscribe, 250);
    const deadline = window.setTimeout(fail, startupDeadline);
    return () => {
      stopProbing();
      window.removeEventListener('message', receive);
      window.removeEventListener('securitypolicyviolation', blocked);
    };
  }, [active, fail]);

  if (!addresses) {
    return (
      <VideoFrame state="failed" {...layout}>
        <p role="status">{messages.videoUnavailable}</p>
      </VideoFrame>
    );
  }

  return (
    <VideoFrame {...layout} state={state} watch={<WatchLink url={addresses.watch} label={messages.watchOnYouTube} />}>
      {state === 'failed' ? (
        <div className="flex flex-col items-center gap-2 p-2 text-center">
          <p role="status" className="text-sm text-muted-foreground">
            {messages.videoUnavailable}
          </p>
          <Button
            ref={action}
            type="button"
            className="ui-control"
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
            <p role="status" className="text-sm text-muted-foreground">
              {messages.loadingVideo}
            </p>
          )}
          {active && (
            <iframe
              ref={frame}
              src={addresses.embed}
              title={title}
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
              allow="encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              onError={fail}
              className="absolute inset-0 size-full border-0"
            />
          )}
        </>
      )}
    </VideoFrame>
  );
}
