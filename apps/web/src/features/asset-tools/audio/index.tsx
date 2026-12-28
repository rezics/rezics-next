import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { choiceGridGroupClass, choiceGridItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Slider } from '@rezics/ui/shadcn/slider';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { readTrack, selection, type Region, type Track } from './signal';

type Props = {
  locale: string;
  file: File | null;
  onSamples?: ((samples: AudioBuffer | undefined) => void) | undefined;
  difference?: number | undefined;
  settings?: { frameRate?: number; spriteColumns?: number; spriteRows?: number } | undefined;
};

export default function AudioTool({ file, locale, onSamples, difference }: Props) {
  const o = { locale: locale as never };
  const [read, setRead] = useState<{ file: File | null; track: Track | 'error' }>();
  useEffect(() => {
    const request = new AbortController();
    setRead(undefined);
    function finish(track: Track | 'error') {
      if (!request.signal.aborted) setRead({ file, track });
    }
    void readTrack(file, request.signal).then(finish, () => finish('error'));
    return () => request.abort();
  }, [file]);
  const track = read && read.file === file ? read.track : undefined;
  const samples = file && track && track !== 'error' ? track.samples : undefined;
  // Withdraw the previous reading before the new picker label can paint, even for a same-name replacement.
  useLayoutEffect(() => {
    if (!samples || !onSamples) return;
    onSamples(samples);
    return () => onSamples(undefined);
  }, [samples, onSamples]);
  if (track === 'error') return <p role="alert">{m.asset_media_bad_audio({}, o)}</p>;
  if (!track)
    return (
      <div role="status">
        <span className="sr-only">{m.asset_media_loading({}, o)}</span>
        <Skeleton className="h-60 w-full motion-reduce:animate-none" />
      </div>
    );
  return <Player track={track} locale={locale} demo={!file} difference={difference} />;
}

type Loop = 'off' | 'continuous' | 'gap';
type Channel = 'stereo' | 'mono' | 'left' | 'right';
type Output = { context: AudioContext; gain: GainNode; split: ChannelSplitterNode | null };

function usePlayback(samples: AudioBuffer, region: Region, loop: Loop, rate: number) {
  const [state, setState] = useState<'idle' | 'starting' | 'playing' | 'error'>('idle');
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(65);
  const [channel, setChannel] = useState<Channel>('stereo');
  const output = useRef<Output | null>(null);
  const mark = useRef(0);
  const remaining = useRef(0);
  const ticket = useRef(0);

  useEffect(
    () => () => {
      ticket.current++;
      if (output.current) void output.current.context.close().catch(() => {});
      output.current = null;
    },
    [],
  );
  function seek(value: number) {
    ticket.current++;
    mark.current = value;
    remaining.current = 0;
    setPosition(value);
    setState('idle');
  }
  async function toggle() {
    if (state === 'playing' || state === 'starting') {
      seek(position);
      return;
    }
    const current = ++ticket.current;
    setState('starting');
    try {
      if (!output.current) {
        const context = new AudioContext();
        const gain = context.createGain();
        // Only explicit mode uses this count. The speaker mix averages a stereo pair.
        gain.channelCount = 1;
        const split = samples.numberOfChannels === 2 ? context.createChannelSplitter(2) : null;
        output.current = { context, gain, split };
      }
      output.current.gain.gain.value = volume / 100;
      await output.current.context.resume();
      if (ticket.current === current) setState('playing');
    } catch {
      if (ticket.current === current) setState('error');
    }
  }
  useEffect(() => {
    if (output.current)
      output.current.gain.gain.setTargetAtTime(volume / 100, output.current.context.currentTime, 0.01);
  }, [volume]);

  useEffect(() => {
    if (state !== 'playing' || !output.current) return;
    // Change the output after volume control. Leave the source and its next scheduled pass alone.
    const { context, gain, split } = output.current;
    gain.channelCountMode = channel === 'mono' ? 'explicit' : 'max';
    if (split && (channel === 'left' || channel === 'right')) {
      gain.connect(split);
      split.connect(context.destination, channel === 'left' ? 0 : 1);
    } else {
      gain.connect(context.destination);
    }
    return () => {
      gain.disconnect();
      split?.disconnect();
    };
  }, [state, channel]);

  useEffect(() => {
    if (state !== 'playing' || !output.current) return;
    const { context, gain } = output.current;
    const { start, end } = region;
    const span = end - start;
    let offset = mark.current >= start && mark.current < end ? mark.current : start;
    let origin = context.currentTime + (loop === 'gap' ? remaining.current / rate : 0);
    const token = ticket.current;
    let source: AudioBufferSourceNode;
    function play() {
      source = context.createBufferSource();
      source.buffer = samples;
      source.loop = loop === 'continuous';
      source.loopStart = start;
      source.loopEnd = end;
      source.playbackRate.value = rate;
      source.connect(gain);
      const finish = origin + (end - offset) / rate;
      source.onended = () => {
        if (ticket.current !== token) return;
        if (loop !== 'gap') return seek(end);
        // Schedule one more pass against the audio clock. Never replay missed passes in a burst.
        source.disconnect();
        origin = Math.max(context.currentTime, finish + span / rate);
        offset = start;
        play();
        update();
      };
      source.start(origin, offset);
      if (loop !== 'continuous') source.stop(finish);
    }
    const update = () => {
      if (ticket.current !== token) return;
      const elapsed = (context.currentTime - origin) * rate;
      remaining.current = Math.max(0, -elapsed);
      const cursor = elapsed < 0 ? end : offset + elapsed;
      mark.current = loop === 'continuous' ? start + ((cursor - start) % span) : Math.min(cursor, end);
      setPosition(mark.current);
    };
    play();
    update();
    const timer = window.setInterval(update, 32);
    return () => {
      window.clearInterval(timer);
      source.onended = null;
      source.stop();
      source.disconnect();
    };
  }, [state, region, samples, loop, rate]);
  return { state, position, seek, toggle, volume, setVolume, channel, setChannel };
}

// Keep untouched waveform times at their decoded precision. A typed start can cross
// the old end while moving to another passage, so never sort or clamp this pair.
type TimeDraft = { start: string | number; end: string | number; submitted?: boolean };

function typedRegion(draft: TimeDraft, duration: number): Region | undefined {
  if (draft.start === '' || draft.end === '') return;
  const start = Number(draft.start);
  const end = Number(draft.end);
  // Subtracting two decimal times can round a one-millisecond interval down.
  const minimum = Math.min(0.001, duration);
  if (start >= 0 && end <= duration && end - start + Number.EPSILON * duration >= minimum) return { start, end };
}

function Control({
  label,
  value,
  locale,
  min,
  max,
  step,
  change,
  text,
}: {
  label: string;
  value: number;
  locale: string;
  min: number;
  max: number;
  step: number;
  change: (value: number) => void;
  text: string;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span id={id}>{label}</span>
        <span className="text-muted-foreground tabular-nums" dir="ltr">
          {text}
        </span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        locale={locale}
        thumbProps={{ 'aria-labelledby': id, 'aria-valuetext': text }}
        value={[value]}
        onValueChange={(v) => change(Array.isArray(v) ? v[0]! : v)}
      />
    </div>
  );
}

function Player({
  track,
  locale,
  demo,
  difference,
}: {
  track: Track;
  locale: string;
  demo: boolean;
  difference: number | undefined;
}) {
  const o = { locale: locale as never };
  const { samples, waves, peak } = track;
  const channels = useMemo(() => {
    const options = { locale: locale as never };
    if (peak === 0) return m.asset_media_samples_zero({}, options);
    if (track.differentPairs === undefined) return;
    if (track.differentPairs === 0) return m.asset_media_channels_identical({}, options);
    return m.asset_media_channels_differ(
      { count: track.differentPairs.toLocaleString(locale), total: samples.length.toLocaleString(locale) },
      options,
    );
  }, [locale, peak, samples.length, track.differentPairs]);
  const { duration } = samples;
  const [loop, setLoop] = useState<Loop>('off');
  const gapId = useId();
  const [rate, setRate] = useState(1);
  const [region, setRegion] = useState<Region>({ start: 0, end: duration });
  const timeId = useId();
  const [draft, setDraft] = useState<TimeDraft>();
  const typed = draft && typedRegion(draft, duration);
  const invalid = !!draft && !typed;
  const showError = invalid && draft.submitted;
  const player = usePlayback(samples, region, loop, rate);
  const gap = (region.end - region.start) / rate;
  const seconds = gap < 0.001 ? '<0.001' : gap.toLocaleString(locale, { maximumFractionDigits: 3 });
  const responding = loop === 'gap' && player.state === 'playing' && player.position === region.end;
  const drag = useRef<{ id: number; time: number } | null>(null);
  const [pending, setPending] = useState<Region>();
  const visible = pending ?? region;
  const playing = player.state === 'playing' || player.state === 'starting';
  const time = (element: HTMLElement, x: number) => {
    const rect = element.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - rect.left) / rect.width)) * duration;
  };
  function choose(next: Region) {
    setDraft(undefined);
    player.seek(next.start);
    setRegion(next);
  }
  function commitTimes() {
    if (typed) choose(typed);
    else if (draft) setDraft({ ...draft, submitted: true });
  }
  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {demo && <span className="text-sm font-medium text-foreground">{m.asset_media_chime({}, o)}</span>}
        <span>{duration.toFixed(3)} s</span>
        <span>
          {m.asset_media_decoded({}, o)} {samples.sampleRate} Hz ·{' '}
          {samples.numberOfChannels === 1 ? m.asset_media_mono({}, o) : m.asset_media_stereo({}, o)}
        </span>
        <span>
          {m.asset_media_peak({}, o)} {peak > 0 ? (20 * Math.log10(peak)).toFixed(1) : '−∞'} dBFS
        </span>
        {channels && <span className="basis-full text-pretty text-foreground">{channels}</span>}
      </div>
      <div
        className="relative flex h-56 touch-pan-y cursor-crosshair flex-col justify-center gap-2 overflow-hidden rounded-xl bg-[#111c2d] py-3 select-none"
        role="img"
        aria-label={m.asset_media_waveform({}, o)}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, time: time(event.currentTarget, event.clientX) };
          player.seek(player.position);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || start.id !== event.pointerId) return;
          setPending(selection(start.time, time(event.currentTarget, event.clientX), duration));
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setPending(undefined);
        }}
        onPointerUp={(event) => {
          const start = drag.current;
          if (!start || start.id !== event.pointerId) return;
          const end = time(event.currentTarget, event.clientX);
          if (Math.abs(start.time - end) * event.currentTarget.clientWidth >= 3 * duration)
            choose(selection(start.time, end, duration));
          else {
            if (end < region.start || end > region.end) setRegion({ start: 0, end: duration });
            player.seek(end);
          }
          drag.current = null;
          setPending(undefined);
        }}
      >
        {waves.map((wave, i) => (
          <svg
            aria-hidden
            key={i}
            className="pointer-events-none min-h-0 w-full flex-1"
            viewBox="0 0 1200 100"
            preserveAspectRatio="none"
          >
            {Array.from({ length: 11 }, (_, n) => (
              <path key={n} d={'M' + (n + 1) * 100 + ' 0v100'} stroke="#334155" strokeWidth={1} />
            ))}
            <path d="M0 50H1200" stroke="#64748b" />
            <path d={wave} stroke={i ? '#8bcdf9' : '#67e8c3'} strokeWidth={1.15} fill="none" />
          </svg>
        ))}
        <div
          className="pointer-events-none absolute inset-y-0 border-x-2 border-teal-200 bg-teal-300/10 shadow-[0_0_0_100vw_rgba(0,0,0,.42)]"
          style={{
            left: (visible.start / duration) * 100 + '%',
            width: ((visible.end - visible.start) / duration) * 100 + '%',
          }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-amber-300"
          style={{ left: (player.position / duration) * 100 + '%' }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{m.asset_media_wave_help({}, o)}</p>
      <Control
        locale={locale}
        label={m.asset_media_position({}, o)}
        value={player.position}
        min={region.start}
        max={region.end}
        step={0.001}
        text={responding ? m.asset_media_reply({}, o) : player.position.toFixed(3) + ' / ' + duration.toFixed(3) + ' s'}
        change={player.seek}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={invalid}
          aria-describedby={showError ? timeId : undefined}
          onClick={() => {
            // Tapping Play need not blur a focused number field.
            commitTimes();
            void player.toggle();
          }}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {playing ? m.asset_media_pause({}, o) : m.asset_media_play({}, o)}
        </Button>
        <Button
          type="button"
          variant={loop !== 'off' ? 'secondary' : 'outline'}
          aria-pressed={loop !== 'off'}
          onClick={() => {
            if (responding) player.seek(region.start);
            setLoop(loop === 'off' ? 'continuous' : 'off');
          }}
        >
          <Repeat aria-hidden />
          {m.asset_media_loop({}, o)}
        </Button>
        <Button type="button" variant="ghost" onClick={() => choose({ start: 0, end: duration })}>
          <RotateCcw aria-hidden />
          {m.asset_media_reset({}, o)}
        </Button>
        {difference !== undefined && (
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-9 max-w-full whitespace-normal tabular-nums"
            disabled={!!draft}
            onClick={() => choose(selection(difference - 0.5, difference + 0.5, duration))}
          >
            {m.asset_media_pair_select({ seconds: difference.toLocaleString(locale, { minimumFractionDigits: 3 }) }, o)}
          </Button>
        )}
        {samples.numberOfChannels === 2 && (
          <ToggleGroup
            value={[player.channel]}
            aria-label={m.asset_media_channel({}, o)}
            variant="outline"
            spacing={0}
            className={choiceGridGroupClass}
            onValueChange={([value]) => {
              if (value === 'stereo' || value === 'mono' || value === 'left' || value === 'right')
                player.setChannel(value);
            }}
          >
            <ToggleGroupItem value="stereo" className={choiceGridItemClass}>
              {m.asset_media_stereo({}, o)}
            </ToggleGroupItem>
            <ToggleGroupItem value="mono" className={choiceGridItemClass}>
              {m.asset_media_mono({}, o)}
            </ToggleGroupItem>
            <ToggleGroupItem value="left" className={choiceGridItemClass}>
              {m.asset_media_listen_left({}, o)}
            </ToggleGroupItem>
            <ToggleGroupItem value="right" className={choiceGridItemClass}>
              {m.asset_media_listen_right({}, o)}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        {loop !== 'off' && (
          <Field orientation="horizontal" className="w-auto gap-2">
            <Checkbox
              id={gapId}
              checked={loop === 'gap'}
              onCheckedChange={(gap) => setLoop(gap ? 'gap' : 'continuous')}
            />
            <FieldLabel htmlFor={gapId} className="min-h-11 cursor-pointer">
              {m.asset_media_gap({ seconds }, o)}
            </FieldLabel>
          </Field>
        )}
      </div>
      {player.state === 'error' && <p role="alert">{m.asset_media_audio_error({}, o)}</p>}
      <div className="grid items-start gap-5 @2xl:grid-cols-2">
        <div className="flex flex-wrap gap-2">
          {(['start', 'end'] as const).map((key) => {
            const value = (draft ?? region)[key];
            const id = timeId + key;
            return (
              <Field key={key} className="min-w-24 flex-1 gap-1">
                <FieldLabel htmlFor={id}>
                  {key === 'start' ? m.asset_media_start({}, o) : m.asset_media_end({}, o)}
                </FieldLabel>
                <Input
                  id={id}
                  type="number"
                  min={0}
                  max={duration}
                  step={0.001}
                  value={typeof value === 'number' ? value.toFixed(3) : value}
                  aria-invalid={showError}
                  aria-describedby={showError ? timeId : undefined}
                  onChange={(event) => {
                    if (playing) player.seek(player.position);
                    setDraft({ ...(draft ?? region), [key]: event.currentTarget.value });
                  }}
                  onBlur={commitTimes}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      event.currentTarget.blur();
                    } else if (event.key === 'Escape' && draft) {
                      event.preventDefault();
                      event.stopPropagation();
                      setDraft(undefined);
                    }
                  }}
                />
              </Field>
            );
          })}
          {showError && (
            <FieldError id={timeId} className="basis-full">
              {m.asset_media_time_range({ seconds: duration.toLocaleString(locale, { maximumFractionDigits: 3 }) }, o)}
            </FieldError>
          )}
        </div>
        <div className="grid gap-4 @sm:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Control
              label={m.asset_media_speed({}, o)}
              locale={locale}
              value={rate}
              min={0.25}
              max={2}
              step={0.05}
              change={setRate}
              text={rate.toFixed(2) + '×'}
            />
            {(rate !== 1 || loop === 'gap') && (
              <p className="text-xs text-muted-foreground">{m.asset_media_pitch({}, o)}</p>
            )}
          </div>
          <Control
            label={m.asset_media_volume({}, o)}
            locale={locale}
            value={player.volume}
            min={0}
            max={100}
            step={1}
            change={player.setVolume}
            text={player.volume + '%'}
          />
        </div>
      </div>
    </div>
  );
}
