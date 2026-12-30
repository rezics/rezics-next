import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PictureInPicture2 } from 'lucide-react';
import { replacingSequencePlayback } from '../media/sequence-navigation';
import { m } from '../paraglide/messages.js';
import { moveSurface, type WatchSession } from './watch-surface';
import { usePictureInPicture, usePicturePreferences } from './pip';
import { MiniPlayer } from './player/mini';
import { Stream } from './stream';

type Props = {
  work: WatchSession;
  ready: (host: HTMLElement, video: HTMLVideoElement) => void;
  close: (host: HTMLElement) => void;
};

export default function WatchPlayer({ work, ready, close }: Props) {
  const { host, video, binding, playback, title, locale } = work;
  const slot = binding?.slot;
  const router = useRouter();
  const native = usePictureInPicture(video, true);
  const { mini: enabled } = usePicturePreferences();
  const [floating, float] = useState(false);
  const returning = useRef(false);
  const [manual, pin] = useState(false);
  const mini = (manual || floating) && !native && !!video;
  const reset = () => {
    pin(false);
    float(false);
  };
  const minimize = () => {
    pin(true);
    requestAnimationFrame(() =>
      host.querySelector<HTMLElement>('[data-slot="video-mini"] button')?.focus({ preventScroll: true }),
    );
  };
  const dismiss = () => {
    video?.pause();
    if (slot) reset();
    else close(host);
  };
  const returnToSlot = (target: HTMLElement) => {
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
    reset();
    requestAnimationFrame(() =>
      host.querySelector<HTMLElement>('[data-slot="video-player"]')?.focus({ preventScroll: true }),
    );
  };
  const restore = () => {
    if (!slot) {
      returning.current = true;
      void router.navigate({ href: work.href });
    } else returnToSlot(slot);
  };

  useLayoutEffect(() => {
    if (!video) return;
    const onEnded = () => {
      if (!slot) close(host);
      else reset();
    };
    const onOtherPlay = (event: Event) => {
      if (
        event.target instanceof HTMLVideoElement &&
        event.target !== video &&
        (event.target.closest('[data-slot="video-player"]') || !event.target.muted)
      )
        close(host);
    };
    document.addEventListener('play', onOtherPlay, true);
    video.addEventListener('ended', onEnded);
    return () => {
      document.removeEventListener('play', onOtherPlay, true);
      video.removeEventListener('ended', onEnded);
    };
  }, [host, video, slot, close]);

  useLayoutEffect(() => {
    if (!slot) {
      if (!work.bound) return;
      if (!video || replacingSequencePlayback(router, work.href)) {
        close(host);
        return;
      }
      // A route can briefly replace its content with a pending view during
      // revalidation. A new binding still needs a successful resolve.
      if (router.state.location.href === work.href) {
        const pending = window.setTimeout(() => close(host), 2500);
        return () => window.clearTimeout(pending);
      }
      if (video.ended || (!manual && (!enabled || (video.paused && !floating)))) close(host);
      else float(true);
      return;
    }
    if (returning.current) {
      returning.current = false;
      returnToSlot(slot);
    }
    if (!video || !enabled) {
      float(false);
      return;
    }
    const update = () => {
      if (document.hidden || !slot.isConnected || host.querySelector(':fullscreen,[data-browser-fullscreen]')) return;
      const rect = slot.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(slot).getPropertyValue('--video-top')) || 0;
      // Restore a little later than we dock, so a touch scroll at the edge
      // cannot bounce between the two presentations.
      if (rect.bottom > top + Math.min(70, rect.height * 0.3)) float(false);
      else if (rect.bottom <= top + 1 && !video.paused && !video.ended && !native) float(true);
    };
    const observer = new IntersectionObserver(update, { threshold: [0, 0.1, 0.3, 0.5, 1] });
    observer.observe(slot);
    let frame = 0;
    const measure = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          update();
        });
    };
    video.addEventListener('playing', update);
    window.addEventListener('scroll', measure, { passive: true });
    document.addEventListener('visibilitychange', measure);
    document.addEventListener('fullscreenchange', measure);
    measure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      video.removeEventListener('playing', update);
      window.removeEventListener('scroll', measure);
      document.removeEventListener('visibilitychange', measure);
      document.removeEventListener('fullscreenchange', measure);
    };
  }, [host, video, slot, enabled, native, close, router, work.href, work.bound]);

  useLayoutEffect(() => {
    if (slot && mini && slot.contains(host)) slot.style.height = host.getBoundingClientRect().height + 'px';
    if (slot && !mini) slot.style.removeProperty('height');
    host.hidden = !slot && !mini;
    moveSurface(host, mini || !slot ? document.body : slot);
  }, [host, slot, mini]);

  return (
    <>
      <Stream
        watch
        mini={mini}
        onMini={!native && slot ? minimize : undefined}
        playback={playback}
        title={title}
        locale={locale}
        start={work.start}
        preferences={work.preferences}
        restore={work.restore}
        autoplay={work.autoplay}
        onReady={(element) => ready(host, element)}
        onPosition={binding?.onPosition}
        onFault={(reason, tracks) => {
          if (binding) binding.onFault(reason, tracks);
          else close(host);
        }}
      />
      {slot &&
        manual &&
        mini &&
        createPortal(
          <button
            type="button"
            className="flex h-full w-full items-center justify-center gap-2 rounded-xl bg-black text-sm font-medium text-white hover:bg-neutral-900"
            onClick={restore}
          >
            <PictureInPicture2 aria-hidden className="size-5" />
            {m.video_player_mini_restore({}, { locale: locale as never })}
          </button>,
          slot,
        )}
      {mini && (
        <MiniPlayer
          host={host}
          video={video}
          title={title}
          credit={playback.credit}
          locale={locale}
          onClose={dismiss}
          onRestore={restore}
        />
      )}
    </>
  );
}
