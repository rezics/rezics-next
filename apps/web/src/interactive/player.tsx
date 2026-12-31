import type { InteractiveLaunch } from '@rezics/operations/interactive-post';
import { Button } from '@rezics/ui/shadcn/button';
import { Maximize, Minimize, Play, RotateCcw, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useReaderVisit } from '../reader/lifetime/index';
import { useViewingModes } from '../video/player/modes';
import { openInteractiveFrame, type InteractiveState } from './frame';
import { interactiveSize } from './size';

type Props = {
  launch: InteractiveLaunch;
  byteCount: number;
  cover?: ReactNode;
  title?: string | undefined;
};

/** Keep closed previews and ordinary text visits free of frame and renderer requests. */
export function InteractivePlayer(props: Props) {
  return <Player key={JSON.stringify(props.launch)} {...props} />;
}

function Player({ launch, byteCount, cover, title }: Props) {
  const [state, setState] = useState<InteractiveState>('idle');
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const view = useViewingModes(host, undefined, undefined, false, false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const stop = useRef<() => void>(undefined);
  const position = useRef<number>(undefined);
  const restore = useRef(false);
  const wasExpanded = useRef(false);
  const reading = launch.purpose === 'read';
  const active = state === 'loading' || state === 'ready';
  const label = m.interactive_player_title();
  const expand = view.browser ? m.subject_gallery_exit_fullscreen() : m.subject_gallery_fullscreen();

  const run = () => {
    if (!stage.current) return;
    if (!active) {
      if (state === 'idle') position.current = trigger.current?.getBoundingClientRect().top;
      if (window.matchMedia('(max-width: 639px)').matches) view.toggleBrowser();
    }
    stop.current = openInteractiveFrame(stage.current, launch, title || label, setState);
  };
  const exit = () => {
    restore.current = true;
    stop.current?.();
    setState('idle');
  };

  useLayoutEffect(() => () => stop.current?.(), []);
  useLayoutEffect(() => {
    const contracted = wasExpanded.current && !view.browser;
    wasExpanded.current = view.browser;
    if (active) {
      if (state === 'loading') close.current?.focus({ preventScroll: true });
      // A slow transfer may finish after the reader has moved on to the next Post.
      if (!view.browser && (state === 'loading' || contracted))
        host?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return;
    }
    if (view.browser) {
      view.toggleBrowser();
      return;
    }
    const target = trigger.current ?? notice.current;
    if ((!restore.current && state === 'idle') || !target) return;
    restore.current = false;
    target.focus({ preventScroll: true });
    if (state === 'idle' && position.current !== undefined)
      window.scrollBy({ top: target.getBoundingClientRect().top - position.current, behavior: 'instant' });
  }, [state, view.browser, host]);

  return (
    <div data-slot="interactive-player" ref={view.slot} className="my-3 min-w-0">
      <div
        ref={view.viewport}
        className={
          view.browser
            ? 'fixed inset-0 z-100 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden overscroll-none border-0 bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-foreground backdrop:bg-background'
            : 'min-w-0'
        }
      >
        <div
          ref={setHost}
          tabIndex={-1}
          role="group"
          aria-label={label}
          className={
            view.browser ? 'flex size-full flex-col outline-none' : 'min-w-0 scroll-mt-20 scroll-mb-4 outline-none'
          }
          onKeyDown={(event) => {
            if (!active || event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            event.stopPropagation();
            if (view.browser) view.toggleBrowser();
            else exit();
          }}
        >
          {state === 'idle' ? (
            <div className="flex min-w-0 items-center gap-3">
              {cover}
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <Button ref={trigger} type="button" variant="outline" className="ui-control max-w-full" onClick={run}>
                  <Play aria-hidden />
                  <span className="min-w-0 whitespace-normal text-start [overflow-wrap:anywhere]">
                    {reading ? m.interactive_player_open() : m.interactive_player_preview()}
                  </span>
                </Button>
                <span className="text-sm text-muted-foreground">{interactiveSize(byteCount)}</span>
              </div>
            </div>
          ) : !active ? (
            <div
              ref={notice}
              tabIndex={-1}
              role="status"
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {state === 'failed' ? m.interactive_player_failed() : m.interactive_player_unavailable()}
              {state === 'failed' ? (
                <Button
                  ref={trigger}
                  type="button"
                  variant="outline"
                  className="ui-control text-foreground"
                  onClick={run}
                >
                  <RotateCcw aria-hidden />
                  {m.changes_retry()}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-1 py-1">
              <Button ref={close} type="button" variant="ghost" className="ui-control me-auto" onClick={exit}>
                <X aria-hidden />
                {reading ? m.interactive_player_back() : m.video_player_close()}
              </Button>
              {state === 'ready' ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  title={m.interactive_player_restart()}
                  aria-label={m.interactive_player_restart()}
                  onClick={run}
                >
                  <RotateCcw aria-hidden />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11"
                title={expand}
                aria-label={expand}
                onClick={view.toggleBrowser}
              >
                {view.browser ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
              </Button>
            </div>
          )}
          <div
            hidden={!active}
            className={
              view.browser
                ? 'relative min-h-0 flex-1 bg-muted'
                : 'relative aspect-video max-h-[75dvh] min-h-52 w-full min-w-0 overflow-hidden rounded-xl bg-muted'
            }
          >
            <div ref={stage} aria-busy={state === 'loading' || undefined} className="absolute inset-0" />
            {active ? <FrameStatus state={state} stop={() => stop.current?.()} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Only an active presentation observes navigation. A return to the same address stays closed. */
function FrameStatus({ state, stop }: { state: 'loading' | 'ready'; stop: () => void }) {
  const visit = useReaderVisit('interactive-post', getLocale(), getLocale);
  useLayoutEffect(() => {
    if (!visit.isCurrent()) stop();
  });
  if (state === 'ready') return null;
  return (
    <div role="status" className="absolute inset-0 grid place-items-center p-4 text-center text-sm">
      {m.interactive_player_loading()}
    </div>
  );
}
