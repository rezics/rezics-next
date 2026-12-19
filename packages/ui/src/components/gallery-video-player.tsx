'use client';

import { ExternalLink, Play } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../shadcn/button';
import { galleryVideoAddresses, parseGalleryVideo, youtubeEmbedOrigin, type GalleryVideoSource } from './gallery-video';

export type GalleryVideoMessages = {
  loadVideo: string;
  closeVideo: string;
  loadingVideo: string;
  videoUnavailable: string;
  retry: string;
  watchOnYouTube: string;
  watchOnSource: (host: string) => string;
};

type PlayerState = 'idle' | 'loading' | 'ready' | 'failed';
const startupDeadline = 12_000;

function WatchLink({ url, label }: { url: string; label: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-md px-2 text-sm text-primary underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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

export function GalleryVideoPlayer({
  source,
  title,
  messages,
  credit,
}: {
  source: GalleryVideoSource;
  title: string;
  messages: GalleryVideoMessages;
  credit?: ReactNode;
}) {
  const external = source.provider === 'external' ? externalAddress(source.href) : undefined;
  return (
    <>
      {source.provider === 'youtube' ? (
        <YouTubePlayer source={source} title={title} messages={messages} />
      ) : external ? (
        <div
          data-slot="gallery-video"
          data-state="external"
          className="flex aspect-video min-w-0 items-center justify-center gap-2 rounded-lg bg-muted p-3"
        >
          <Play aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          <WatchLink url={external.href} label={messages.watchOnSource(external.hostname)} />
        </div>
      ) : (
        <p role="status">{messages.videoUnavailable}</p>
      )}
      {credit ? <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{credit}</p> : null}
    </>
  );
}

function YouTubePlayer({
  source,
  title,
  messages,
}: {
  source: Extract<GalleryVideoSource, { provider: 'youtube' }>;
  title: string;
  messages: GalleryVideoMessages;
}) {
  const [state, setState] = useState<PlayerState>('idle');
  const [origin, setOrigin] = useState<string>();
  const frame = useRef<HTMLIFrameElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const fail = useCallback(() => {
    restoreFocus.current = document.activeElement === frame.current;
    setState('failed');
  }, []);
  useLayoutEffect(() => {
    if (state !== 'failed' || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body) action.current?.focus({ preventScroll: true });
  }, [state]);

  const addresses = galleryVideoAddresses(source, origin);
  const active = state === 'loading' || state === 'ready';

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

  if (!addresses) return <p role="status">{messages.videoUnavailable}</p>;

  const toggle = () => {
    if (active) setState('idle');
    else {
      setOrigin(window.location.origin);
      setState('loading');
    }
  };
  return (
    <div data-slot="gallery-video" data-state={state} className="relative min-w-0">
      <div className="relative grid aspect-video min-h-[200px] place-items-center overflow-hidden rounded-lg bg-muted">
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
      </div>
      <div
        className={
          active
            ? 'mt-2 flex flex-wrap items-center gap-2'
            : 'absolute inset-0 flex flex-col items-center justify-center gap-1 p-2'
        }
      >
        <Button
          ref={action}
          type="button"
          variant={active ? 'outline' : 'default'}
          className="ui-control"
          onClick={toggle}
        >
          {!active && <Play aria-hidden="true" className="size-4 fill-current" />}
          {active ? messages.closeVideo : state === 'failed' ? messages.retry : messages.loadVideo}
        </Button>
        <WatchLink url={addresses.watch} label={messages.watchOnYouTube} />
      </div>
      {state === 'loading' || state === 'failed' ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {state === 'loading' ? messages.loadingVideo : messages.videoUnavailable}
        </p>
      ) : null}
    </div>
  );
}
