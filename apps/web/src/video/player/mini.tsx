import { Slider } from '@videojs/react';
import { Maximize2, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { videoTime } from '../links';
import player from './player.module.css';
import styles from './mini.module.css';

type Props = {
  host: HTMLElement;
  video: HTMLVideoElement;
  title: string;
  credit?: string | undefined;
  locale: string;
  onRestore: () => void;
  onClose: () => void;
};

type Corner = { right: boolean; bottom: boolean };
type Box = { left: number; top: number; width: number };
type Drag = Box & { id: number; x: number; y: number; resizing: boolean; last?: Box };
const ratio = 16 / 9;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// The player moves outside the route, so read the active shell's measured bars instead of inheriting them.
function bounds(host: HTMLElement) {
  const doc = host.ownerDocument;
  const shell = doc.querySelector('[data-phone-navigation-clearance]');
  const bars = shell && getComputedStyle(shell);
  const page = shell?.querySelector<HTMLElement>('[data-shell-page]');
  const css = getComputedStyle(host);
  const inset = (edge: string) => parseFloat(css.getPropertyValue('--safe-' + edge)) || 0;
  const header = parseFloat(bars?.getPropertyValue('--shell-header-height') ?? '') || 0;
  const nav = parseFloat(bars?.getPropertyValue('--bottom-nav-height') ?? '') || 0;
  const { clientWidth, clientHeight } = doc.documentElement;
  const viewport = doc.defaultView?.visualViewport;
  const gap = clientWidth < 768 ? 10 : 20;
  const left = Math.max(viewport?.offsetLeft ?? 0, inset('left')) + gap;
  const right =
    Math.min(viewport ? viewport.offsetLeft + viewport.width : clientWidth, clientWidth - inset('right')) - gap;
  const top = Math.max(viewport?.offsetTop ?? 0, inset('top'), header) + gap;
  const bottom =
    Math.min(
      viewport ? viewport.offsetTop + viewport.height : clientHeight,
      clientHeight - Math.max(inset('bottom'), nav),
    ) - gap;
  const max = Math.max(1, Math.floor(Math.min(640, right - left, (bottom - top) * ratio)));
  const min = Math.min(208, max);
  const normal = clientWidth < 660 ? clamp(clientWidth * 0.6, 224, 296) : clamp(clientWidth * 0.27, 304, 400);
  const longPage = page && page.offsetHeight > clientHeight - header - nav ? page : null;
  return { left, top, right, bottom, min, max, normal: Math.round(normal), longPage, gap };
}

function useDock(host: HTMLElement) {
  const [area, setArea] = useState(() => bounds(host));
  const [corner, setCorner] = useState<Corner>({ right: true, bottom: true });
  const [size, setSize] = useState<number>();
  const [moving, setMoving] = useState<Box>();
  const drag = useRef<Drag | null>(null);
  const width = clamp(size ?? area.normal, area.min, area.max);
  const dock = (w: number) => ({
    left: corner.right ? area.right - w : area.left,
    top: corner.bottom ? area.bottom - w / ratio : area.top,
    width: w,
  });

  useLayoutEffect(() => {
    host.classList.add(styles.host!);
    const slot = host.querySelector<HTMLElement>('[data-slot="video-player-slot"]');
    if (slot) slot.inert = true;
    const doc = host.ownerDocument;
    const viewport = doc.defaultView?.visualViewport;
    let shell: Element | null = null;
    const observer = new MutationObserver(update);
    const resize = new ResizeObserver(update);
    function update() {
      const next = doc.querySelector('[data-phone-navigation-clearance]');
      if (next !== shell) {
        observer.disconnect();
        shell = next;
        if (shell) observer.observe(shell, { attributes: true, attributeFilter: ['style'] });
      }
      setArea(bounds(host));
    }
    // Don't conceal a newly focused control while someone reads or fills in a form.
    function reveal(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement) || host.contains(target) || !target.matches(':focus-visible')) return;
      const item = target.getBoundingClientRect();
      const mini = host.getBoundingClientRect();
      if (
        item.height > mini.height ||
        item.right <= mini.left ||
        item.left >= mini.right ||
        item.bottom <= mini.top ||
        item.top >= mini.bottom
      )
        return;
      setCorner((current) => ({ ...current, bottom: !current.bottom }));
    }
    update();
    resize.observe(doc.documentElement);
    const header = doc.querySelector('[data-shell-header]');
    if (header) resize.observe(header);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    doc.addEventListener('focusin', reveal);
    return () => {
      resize.disconnect();
      observer.disconnect();
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      doc.removeEventListener('focusin', reveal);
      if (slot) slot.inert = false;
      host.classList.remove(styles.host!);
      for (const key of ['--mini-x', '--mini-y', '--mini-size']) host.style.removeProperty(key);
    };
  }, [host]);

  // Let the final line scroll above the window. Keep this space when switching corners
  // so dragging away from the bottom never pulls the page under the pointer.
  useLayoutEffect(() => {
    const page = area.longPage;
    if (!page) return;
    page.style.setProperty('--video-mini-height', Math.ceil(width / ratio + area.gap) + 'px');
    return () => {
      page.style.removeProperty('--video-mini-height');
    };
  }, [area.longPage, area.gap, width]);

  const box = moving ?? dock(width);
  useLayoutEffect(() => {
    host.style.setProperty('--mini-x', box.left + 'px');
    host.style.setProperty('--mini-y', box.top + 'px');
    host.style.setProperty('--mini-size', box.width + 'px');
  }, [host, box.left, box.top, box.width]);

  function start(event: PointerEvent<HTMLButtonElement>, resizing: boolean) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { left, top, width } = host.getBoundingClientRect();
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left,
      top,
      width,
      resizing,
    };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const previous = drag.current;
    if (!previous || previous.id !== event.pointerId) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    if (!previous.last && Math.hypot(dx, dy) < 5) return;
    if (previous.resizing) {
      previous.last = dock(clamp(previous.width + (corner.right ? -dx : dx), area.min, area.max));
    } else {
      previous.last = {
        left: clamp(previous.left + dx, area.left, area.right - width),
        top: clamp(previous.top + dy, area.top, area.bottom - width / ratio),
        width,
      };
    }
    setMoving(previous.last);
  }

  function release(event: PointerEvent<HTMLButtonElement>) {
    const previous = drag.current;
    if (!previous || previous.id !== event.pointerId) return;
    const box = previous.last;
    if (box && event.type === 'pointerup') {
      if (previous.resizing) setSize(box.width);
      else
        setCorner({
          right: box.left + box.width / 2 > (area.left + area.right) / 2,
          bottom: box.top + box.width / ratio / 2 > (area.top + area.bottom) / 2,
        });
    }
    setMoving(undefined);
    // The browser may deliver a click to the capture target after a drag.
    previous.id = -1;
  }

  function handle(resizing: boolean, click: () => void) {
    return {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => start(event, resizing),
      onPointerMove: move,
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onClick: (event: MouseEvent) => {
        if (!event.detail || !drag.current?.last) click();
      },
      onKeyDown: (event: KeyboardEvent) => {
        const key = event.key;
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
        event.preventDefault();
        if (resizing) {
          const larger = key === 'ArrowUp' || key === (corner.right ? 'ArrowLeft' : 'ArrowRight');
          setSize(clamp(width + (larger ? 32 : -32), area.min, area.max));
        } else {
          setCorner({
            right: key === 'ArrowRight' || (key !== 'ArrowLeft' && corner.right),
            bottom: key === 'ArrowDown' || (key !== 'ArrowUp' && corner.bottom),
          });
        }
      },
    };
  }
  return {
    handle,
    right: corner.right,
    moving: !!moving,
    resize: () => setSize(width > area.normal ? area.normal : area.max),
  };
}

function state(video: HTMLVideoElement) {
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  return {
    duration,
    time: video.currentTime,
    paused: video.paused,
    ended: video.ended,
    muted: video.muted || !video.volume,
  };
}

function clock(seconds: number) {
  return videoTime(Math.floor(seconds) * 1000).replace(/^0(\d:)/, '$1');
}

export function MiniPlayer({ host, video, title, credit, locale, onRestore, onClose }: Props) {
  const dock = useDock(host);
  const [{ duration, time, paused, ended, muted }, setState] = useState(() => state(video));
  const o = { locale: locale as never };
  const restore = m.video_player_mini_restore({}, o);
  const close = m.video_player_mini_close({}, o);
  const resize = m.video_player_mini_resize({}, o);

  useLayoutEffect(() => {
    const events = ['play', 'pause', 'ended', 'timeupdate', 'volumechange', 'durationchange'];
    const read = () => setState(state(video));
    read();
    for (const name of events) video.addEventListener(name, read);
    return () => {
      for (const name of events) video.removeEventListener(name, read);
    };
  }, [video]);

  function play() {
    if (!video.paused && !video.ended) video.pause();
    else void video.play().catch(() => setState(state(video)));
  }
  function mute() {
    if (!video.volume) video.volume = 1;
    video.muted = !muted;
  }
  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'escape') onClose();
    else if (key === 'k') play();
    else if (key === 'm') mute();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div
      data-slot="video-mini"
      role="region"
      aria-label={m.video_player_mini({}, o)}
      className={styles.controls}
      data-moving={dock.moving || undefined}
      data-paused={paused || undefined}
      onKeyDown={keydown}
    >
      <button
        type="button"
        className={styles.picture}
        aria-label={restore}
        aria-description={title + '. ' + m.video_player_mini_move({}, o)}
        {...dock.handle(false, onRestore)}
      >
        <span className={styles.caption}>
          <bdi>{title}</bdi>
          {credit && <bdi>{credit}</bdi>}
        </span>
        <span className={styles.restore} title={restore}>
          <Maximize2 aria-hidden />
        </span>
      </button>
      <button
        type="button"
        className={styles.close}
        aria-label={close}
        title={close}
        aria-keyshortcuts="Escape"
        onClick={onClose}
      >
        <X aria-hidden />
      </button>
      <button
        type="button"
        className={styles.resize}
        data-right={dock.right || undefined}
        title={resize}
        aria-label={resize}
        {...dock.handle(true, dock.resize)}
      />
      <div className={styles.transport}>
        <button
          type="button"
          aria-keyshortcuts="K"
          aria-label={paused ? m.asset_media_play({}, o) : m.asset_media_pause({}, o)}
          onClick={play}
        >
          {ended ? (
            <RotateCcw aria-hidden />
          ) : paused ? (
            <Play aria-hidden fill="currentColor" />
          ) : (
            <Pause aria-hidden fill="currentColor" />
          )}
        </button>
        <button
          type="button"
          aria-keyshortcuts="M"
          aria-label={muted ? m.video_player_unmute({}, o) : m.video_player_mute({}, o)}
          onClick={mute}
        >
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </button>
        <span dir="ltr" className={styles.time}>
          {clock(time)}
          {duration > 0 && <span> / {clock(duration)}</span>}
        </span>
      </div>
      {duration > 0 && (
        <Slider.Root
          className={player.seek + ' ' + styles.seek}
          label={m.asset_media_position({}, o)}
          min={0}
          max={duration}
          step={1}
          largeStep={5}
          value={time}
          onValueChange={(value) => {
            video.currentTime = value;
          }}
        >
          <Slider.Track className={player.track}>
            <Slider.Fill className={player.fill} />
          </Slider.Track>
          <Slider.Thumb className={player.thumb} aria-valuetext={clock(time)} />
        </Slider.Root>
      )}
    </div>
  );
}
