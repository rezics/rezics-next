import { Slider } from '@rezics/ui/shadcn/slider';
import { Switch } from '@rezics/ui/shadcn/switch';
import { usePlayer } from '@videojs/react/video';
import {
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Check,
  MessageSquareOff,
  MessageSquareText,
  MoveLeft,
} from 'lucide-react';
import { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { VideoExtensionContext, type VideoExtensionProps } from '../extension';
import { PlayerPanel } from '../player/panel';
import styles from '../player/player.module.css';
import { attachDanmaku, colors, type DanmakuComment, type DisplayOptions } from './layer';

export type { DanmakuComment };

type Color = DanmakuComment['color'];
type Position = DanmakuComment['position'];
type Preferences = DisplayOptions & { enabled: boolean; opacity: number };
export type DanmakuLabels = {
  title: string;
  show: string;
  compose: string;
  send: string;
  position: string;
  color: string;
  positions: Record<Position, string>;
  colors: Record<Color, string>;
  density: string;
  size: string;
  area: string;
  opacity: string;
};

type Track = {
  timelineId: string;
  comments: readonly DanmakuComment[];
  labels: DanmakuLabels;
  send: (comment: DanmakuComment) => void;
};

const TrackContext = createContext<
  | (Track & {
      preferences: Preferences;
      change: (values: Partial<Preferences>) => void;
    })
  | null
>(null);

const extension = { Layer, Controls };

export function DanmakuProvider({ children, comments, ...track }: Track & { children: ReactNode }) {
  const sorted = useMemo(() => [...comments].sort((a, b) => a.startMs - b.startMs), [comments]);
  const [preferences, setPreferences] = useState<Preferences>({
    enabled: true,
    opacity: 95,
    density: 100,
    area: 75,
    size: 100,
  });
  return (
    <TrackContext.Provider
      value={{
        ...track,
        comments: sorted,
        preferences,
        change: (values) => setPreferences((previous) => ({ ...previous, ...values })),
      }}
    >
      <VideoExtensionContext.Provider value={extension}>{children}</VideoExtensionContext.Provider>
    </TrackContext.Provider>
  );
}

function useTrack({ playback }: VideoExtensionProps) {
  const track = useContext(TrackContext);
  return track?.timelineId === playback.timelineId ? track : null;
}

function Layer(props: VideoExtensionProps) {
  const track = useTrack(props);
  const canvas = useRef<HTMLCanvasElement>(null);
  const visible = usePlayer((state) => state.controlsVisible);
  const { size, density, area, enabled, opacity } = track?.preferences ?? {};
  const comments = track?.comments;
  useLayoutEffect(() => {
    if (!canvas.current || !enabled || !size || !density || !area || !comments) return;
    const controls = visible
      ? {
          upper: Array.from(props.host.querySelectorAll<HTMLElement>(`.${styles.title}, .${styles.tools}`)),
          center: props.host.querySelector<HTMLElement>(`.${styles.center} > button:nth-child(2)`),
        }
      : undefined;
    return attachDanmaku(canvas.current, props.video, comments, { size, density, area }, controls);
  }, [props.video, props.host, visible, enabled, comments, size, density, area]);
  return enabled ? (
    <canvas
      ref={canvas}
      aria-hidden
      data-slot="danmaku"
      className="pointer-events-none absolute inset-0 z-[1] size-full rounded-[inherit]"
      style={{ opacity: (opacity ?? 100) / 100 }}
    />
  ) : null;
}

const modes = { scroll: MoveLeft, top: ArrowUpToLine, bottom: ArrowDownToLine };
const ranges = { opacity: [20, 100, 5], density: [25, 100, 25], area: [25, 100, 25], size: [75, 150, 25] } as const;

function Controls(props: VideoExtensionProps) {
  const track = useTrack(props);
  if (!track) return null;
  return <DanmakuControls key={track.timelineId} track={track} video={props.video} host={props.host} />;
}

function DanmakuControls({
  track,
  video,
  host,
}: {
  track: NonNullable<ReturnType<typeof useTrack>>;
  video: HTMLVideoElement;
  host: HTMLElement;
}) {
  const { labels, preferences, change, send } = track;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [color, setColor] = useState<Color>('white');
  const [position, setPosition] = useState<Position>('scroll');
  const group = useId();
  const Icon = preferences.enabled ? MessageSquareText : MessageSquareOff;
  const canSend = usePlayer((state) => state.duration > 0 && !state.ended);
  const ready = !!draft.trim() && preferences.enabled && canSend;
  return (
    <>
      <PlayerPanel
        title={labels.title}
        host={host}
        open={open}
        onOpen={() => setOpen(true)}
        onClose={() => setOpen(false)}
        trigger={
          <button
            type="button"
            className={styles.button}
            data-active={preferences.enabled ? '' : undefined}
            aria-label={labels.title}
          >
            <Icon aria-hidden />
          </button>
        }
      >
        <div className="grid gap-2 px-2 pb-2 text-sm font-medium text-white">
          <label className="flex min-h-10 cursor-pointer items-center justify-between gap-2 pe-1">
            {labels.show}
            <Switch
              aria-label={labels.show}
              checked={preferences.enabled}
              onCheckedChange={(enabled) => change({ enabled })}
              className="data-checked:bg-(--played) data-unchecked:bg-white/30 [&_[data-slot=switch-thumb]]:bg-white"
            />
          </label>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!ready || video.ended || !video.readyState) return;
              send({ startMs: Math.floor(video.currentTime * 1000), text: draft.trim(), position, color, mine: true });
              setDraft('');
              setOpen(false);
            }}
          >
            <div className="flex items-center rounded-[1.25rem] bg-white/10 pe-1 ring-inset focus-within:ring-2 focus-within:ring-white/70">
              <input
                dir="auto"
                type="text"
                aria-label={labels.compose}
                placeholder={labels.compose}
                maxLength={72}
                disabled={!preferences.enabled}
                className="min-w-0 grow bg-transparent px-3 py-2.5 text-base font-normal placeholder:text-white/60 focus:outline-none disabled:opacity-50"
                value={draft}
                onChange={(event) => setDraft(event.currentTarget.value)}
              />
              <button
                type="submit"
                aria-label={labels.send}
                title={labels.send}
                disabled={!ready}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-(--played) text-white hover:brightness-110 disabled:bg-white/10 disabled:text-white/40"
              >
                <ArrowUp className="size-5" aria-hidden />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 py-1">
              <fieldset className="flex flex-wrap">
                <legend className="sr-only">{labels.position}</legend>
                {(Object.keys(modes) as Position[]).map((mode) => {
                  const Symbol = modes[mode];
                  return (
                    <label key={mode} className="cursor-pointer" title={labels.positions[mode]}>
                      <input
                        type="radio"
                        name={group + '-mode'}
                        aria-label={labels.positions[mode]}
                        value={mode}
                        className="peer sr-only"
                        checked={position === mode}
                        onChange={() => setPosition(mode)}
                      />
                      <span className="grid size-9 place-items-center rounded-xl text-white/65 hover:bg-white/10 peer-checked:bg-white/15 peer-checked:text-white peer-focus-visible:outline-2">
                        <Symbol className="size-4" aria-hidden />
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              <fieldset className="flex">
                <legend className="sr-only">{labels.color}</legend>
                {(Object.keys(colors) as Color[]).map((key) => (
                  <label key={key} className="cursor-pointer" title={labels.colors[key]}>
                    <input
                      type="radio"
                      name={group + '-color'}
                      aria-label={labels.colors[key]}
                      value={key}
                      className="peer sr-only"
                      checked={color === key}
                      onChange={() => setColor(key)}
                    />
                    <span className="grid size-9 place-items-center rounded-xl hover:bg-white/10 peer-focus-visible:outline-2">
                      <span
                        className="grid size-5 place-items-center rounded-full"
                        style={{ backgroundColor: colors[key] }}
                      >
                        {color === key && <Check className="size-3.5 text-black" strokeWidth={3} aria-hidden />}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            </div>
          </form>
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 border-t border-white/10 pt-2">
            {(Object.keys(ranges) as keyof typeof ranges).map((key) => {
              const [min, max, step] = ranges[key];
              const label = group + '-' + key;
              return (
                <div key={key} className="contents">
                  <span className="max-w-28 wrap-anywhere" id={label}>
                    {labels[key]}
                  </span>
                  <Slider
                    className="flex min-h-9 items-center [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:bg-white/25 [&_[data-slot=slider-range]]:bg-white [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:border-white"
                    min={min}
                    max={max}
                    step={step}
                    value={[preferences[key]]}
                    thumbProps={{ 'aria-labelledby': label, 'aria-valuetext': preferences[key] + '%' }}
                    onValueChange={(value) => change({ [key]: Array.isArray(value) ? value[0] : value })}
                  />
                  <span className="text-end text-xs text-white/70 tabular-nums">{preferences[key]}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </PlayerPanel>
    </>
  );
}
