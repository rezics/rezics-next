import { getLocale } from '../paraglide/runtime.js';
import { PlaylistPicker } from './playlist';
import { useEffect, useRef, useState } from 'react';
import { readRecording } from '@rezics/client/music-library';
import { Button } from '@rezics/ui/shadcn/button';
import { Play, Pause, Repeat, SkipBack, SkipForward, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { time } from './time';
import type { Playlist } from './dock';

type Playback = {
  pause: () => void;
  resume: () => void;
  seek: (position: number) => void;
  loop: (on: boolean) => void;
  volume: (level: number) => void;
};

export default function Controls({
  list,
  close,
  play,
}: {
  list: Playlist & { context: AudioContext | null };
  close: () => void;
  play: (list: Playlist) => void;
}) {
  const { items, index, call, preview, context } = list;
  const item = items[index]!;
  const [progress, setProgress] = useState(0);
  const [state, setState] = useState<'loading' | 'failed' | 'playing' | 'paused'>('loading');
  const [position, setPosition] = useState(0);
  const [repeat, setRepeat] = useState(false);
  const [level, setLevel] = useState(1);
  const handle = useRef<Playback | null>(null);
  const next = index + 1 < items.length;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let source: AudioBufferSourceNode | undefined;
    let timer: number | undefined;
    let disposeMedia: (() => void) | undefined;
    function stop() {
      if (source) {
        source.onended = null;
        source.stop();
        source.disconnect();
        source = undefined;
      }
    }
    async function prepare() {
      const bytes = await readRecording(call, item, signal, preview, setProgress);
      // Decode short tracks at their native rate. Long compressed files may expand to several GiB.
      if (!context || item.duration * item.sampleRate * item.channels * 4 > 160 * 1024 * 1024) {
        const media = new Audio();
        const url = URL.createObjectURL(new Blob([bytes], { type: item.mediaType }));
        const start = (item.loopStartFrame ?? 0) / item.sampleRate;
        const end = item.loopEndFrame === undefined ? item.duration : item.loopEndFrame / item.sampleRate;
        let looping = false;
        function resume() {
          void media.play().catch((error) => {
            if (!signal.aborted) setState(error?.name === 'NotAllowedError' ? 'paused' : 'failed');
          });
        }
        function pause() {
          media.pause();
          setState('paused');
        }
        media.onplaying = () => setState('playing');
        media.onerror = () => setState('failed');
        media.onended = () => {
          if (signal.aborted) return;
          if (looping) {
            media.currentTime = start;
            resume();
            return;
          }
          pause();
          media.currentTime = 0;
          if (next) play({ ...list, index: index + 1 });
        };
        disposeMedia = () => {
          media.onended = null;
          media.onerror = null;
          media.onplaying = null;
          media.pause();
          media.removeAttribute('src');
          media.load();
          URL.revokeObjectURL(url);
        };
        handle.current = {
          pause,
          resume,
          seek: (value) => {
            media.currentTime = value;
          },
          loop(on) {
            looping = on;
            media.loop = on && item.loopEndFrame === undefined;
            setRepeat(on);
          },
          volume(value) {
            media.volume = value;
            setLevel(value);
          },
        };
        timer = window.setInterval(() => {
          if (looping && media.currentTime >= end) media.currentTime = start;
          setPosition(media.currentTime);
        }, 50);
        media.src = url;
        if (!document.hidden) resume();
        else pause();
        return;
      }
      const ctx = context;
      const audio = await ctx.decodeAudioData(bytes.buffer);
      signal.throwIfAborted();
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      const start = (item.loopStartFrame ?? 0) / item.sampleRate;
      const end =
        item.loopEndFrame === undefined
          ? audio.duration
          : Math.min(audio.duration, item.loopEndFrame / item.sampleRate);
      if (!(end > start)) throw new Error();
      let looping = false;
      let offset = 0;
      let since = 0;
      function now() {
        const second = offset + (source ? ctx.currentTime - since : 0);
        return looping && second >= end ? start + ((second - start) % (end - start)) : Math.min(audio.duration, second);
      }
      function pause() {
        offset = now();
        stop();
        setPosition(offset);
        setState('paused');
      }
      function resume() {
        if (source || signal.aborted) return;
        if (offset >= audio.duration || (looping && offset >= end)) offset = looping ? start : 0;
        source = ctx.createBufferSource();
        source.buffer = audio;
        source.loopStart = start;
        source.loopEnd = end;
        source.loop = looping;
        source.connect(gain);
        source.onended = () => {
          if (signal.aborted) return;
          source?.disconnect();
          source = undefined;
          offset = 0;
          setPosition(0);
          setState('paused');
          if (next) play({ ...list, index: index + 1 });
        };
        since = ctx.currentTime;
        source.start(0, offset);
        setState('playing');
        void ctx.resume().catch(() => {
          if (!signal.aborted) pause();
        });
      }
      function seek(second: number) {
        const playing = !!source;
        stop();
        offset = second;
        setPosition(offset);
        if (playing) resume();
      }
      handle.current = {
        pause,
        resume,
        seek,
        loop(on) {
          const at = now();
          looping = on;
          setRepeat(on);
          seek(on && at >= end ? start : at);
        },
        volume(value) {
          gain.gain.value = value;
          setLevel(value);
        },
      };
      timer = window.setInterval(() => {
        if (source) setPosition(now());
      }, 150);
      if (ctx.state === 'running' && !document.hidden) resume();
      else pause();
    }
    setState('loading');
    setProgress(0);
    setPosition(0);
    setLevel(1);
    setRepeat(false);
    void prepare().catch(() => {
      if (!signal.aborted) setState('failed');
    });
    const hide = () => {
      if (document.hidden) handle.current?.pause();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      controller.abort();
      stop();
      disposeMedia?.();
      handle.current = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [list, call, item, index, preview, context, next, play]);
  const busy = state === 'loading';
  const playing = state === 'playing';
  const ready = playing || state === 'paused';
  return (
    <aside
      aria-label={m.music_playback_playlist()}
      className="fixed inset-x-0 bottom-[var(--bottom-nav-height,0px)] z-40 border-t bg-background shadow-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(10rem,2fr)_auto_auto]">
        <div className="min-w-0 text-sm">
          <p className="truncate font-semibold">{item.title}</p>
          <p className="truncate text-xs text-muted-foreground" role="status">
            {busy
              ? m.asset_media_loading() + ' ' + Math.round(progress * 100) + '%'
              : state === 'failed'
                ? m.asset_media_audio_error()
                : item.attribution}
          </p>
        </div>
        <div className="flex items-center">
          {items.length > 1 && (
            <Button
              size="icon"
              variant="ghost"
              disabled={!index}
              aria-label={m.music_playback_previous()}
              onClick={() => play({ ...list, index: index - 1 })}
            >
              <SkipBack />
            </Button>
          )}
          <Button
            className="rounded-full"
            size="icon"
            disabled={busy}
            aria-label={playing ? m.asset_media_pause() : m.asset_media_play()}
            onClick={() =>
              state === 'failed' ? play(list) : playing ? handle.current?.pause() : handle.current?.resume()
            }
          >
            {playing ? <Pause /> : <Play />}
          </Button>
          {items.length > 1 && (
            <Button
              size="icon"
              variant="ghost"
              disabled={!next}
              aria-label={m.music_playback_next()}
              onClick={() => play({ ...list, index: index + 1 })}
            >
              <SkipForward />
            </Button>
          )}
          <Button
            size="icon"
            variant={repeat ? 'secondary' : 'ghost'}
            aria-label={m.asset_media_loop()}
            aria-pressed={repeat}
            disabled={!ready}
            onClick={() => handle.current?.loop(!repeat)}
          >
            <Repeat />
          </Button>
          <PlaylistPicker
            items={items}
            current={index}
            select={(index) => play({ ...list, index })}
            locale={getLocale()}
            dock
          />
          <Button size="icon" variant="ghost" className="sm:hidden" aria-label={m.music_sheet_close()} onClick={close}>
            <X />
          </Button>
        </div>
        <div className="col-span-2 flex items-center gap-2 text-xs tabular-nums sm:col-span-1">
          {time(position)}
          <input
            type="range"
            aria-label={m.asset_media_position()}
            className="h-9 min-w-0 flex-1 accent-primary"
            min={0}
            max={item.duration}
            step={0.01}
            disabled={!ready}
            value={position}
            onChange={(e) => handle.current?.seek(e.target.valueAsNumber)}
          />
          {time(item.duration)}
        </div>
        <input
          type="range"
          aria-label={m.asset_media_volume()}
          className="hidden h-9 w-20 accent-primary md:block"
          disabled={!ready}
          min={0}
          max={1}
          step={0.01}
          value={level}
          onChange={(e) => handle.current?.volume(e.target.valueAsNumber)}
        />
        <Button
          size="icon"
          variant="ghost"
          className="hidden sm:inline-flex"
          aria-label={m.music_sheet_close()}
          onClick={close}
        >
          <X />
        </Button>
      </div>
    </aside>
  );
}
