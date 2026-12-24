import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Slider } from '@rezics/ui/shadcn/slider';
import { Download, Pause, Play } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { cellRect, previewSettings, type ImageSettings } from './sheet';
import { demoSettings, readRaster, releaseRaster, type Raster } from './source';
import { checker, isolateChannel, Viewport, type Channel } from './viewport';

type Props = { locale: string; file: File | null; settings?: ImageSettings | undefined };

export default function ImageTool({ locale, file, settings }: Props) {
  const o = { locale: locale as never };
  const [result, setResult] = useState<Raster | 'error' | null>(null);
  useEffect(() => {
    const request = new AbortController();
    let current: Raster | undefined;
    setResult(null);
    void readRaster(file, request.signal).then(
      (image) => {
        if (request.signal.aborted) releaseRaster(image);
        else {
          current = image;
          setResult(image);
        }
      },
      () => {
        if (!request.signal.aborted) setResult('error');
      },
    );
    return () => {
      request.abort();
      if (current) releaseRaster(current);
    };
  }, [file]);
  if (result === 'error')
    return (
      <p role="alert" className="text-sm text-destructive">
        {m.asset_media_bad_image({}, o)}
      </p>
    );
  if (!result)
    return (
      <div role="status">
        <span className="sr-only">{m.asset_media_loading({}, o)}</span>
        <Skeleton className="h-64 w-full motion-reduce:animate-none" />
      </div>
    );
  return <Editor locale={locale} source={result} file={file} settings={file ? settings : demoSettings} />;
}

function Picker<T extends string>({
  label,
  value,
  items,
  change,
}: {
  label: string;
  value: T;
  items: { value: T; label: string }[];
  change: (value: T) => void;
}) {
  const id = useId();
  return (
    <Field className="min-w-36 flex-1 gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select<T, false>
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next) change(next);
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function NumberControl({
  label,
  value,
  max,
  change,
}: {
  label: string;
  value: number;
  max: number;
  change: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  return (
    <Field className="min-w-20 flex-1 gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        min={1}
        max={max}
        step={1}
        value={draft ?? value}
        onChange={(event) => {
          const { value, valueAsNumber } = event.currentTarget;
          setDraft(value);
          if (Number.isInteger(valueAsNumber) && valueAsNumber >= 1 && valueAsNumber <= max) change(valueAsNumber);
        }}
        onBlur={() => setDraft(undefined)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    </Field>
  );
}

function Editor({ locale, source, settings, file }: Props & { source: Raster }) {
  const o = { locale: locale as never };
  const [grid, setGrid] = useState(() => previewSettings(source, settings));
  const [mode, setMode] = useState<'image' | 'tile' | 'sprite'>(grid.columns * grid.rows > 1 ? 'sprite' : 'image');
  const [channel, setChannel] = useState<Channel>('rgba');
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState(0);
  const [download, setDownload] = useState<'ready' | 'saving' | 'error'>('ready');
  const cell = cellRect(source, grid, frame);
  const frames = grid.columns * grid.rows;
  const preview = useRef<HTMLCanvasElement>(null);
  const frameLabel = useId();
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id: number;
    function advance(now: number) {
      const elapsed = Math.floor(((now - last) * grid.fps) / 1000);
      if (elapsed > 0) {
        last += (elapsed * 1000) / grid.fps;
        setFrame((previous) => (previous + elapsed) % frames);
      }
      id = requestAnimationFrame(advance);
    }
    id = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(id);
  }, [playing, grid.fps, frames]);
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || mode !== 'sprite') return;
    const { x, y, width, height } = cellRect(source, grid, frame);
    const ratio = Math.min(512 / width, 512 / height, 1);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
    isolateChannel(ctx, channel, 0, 0, canvas.width, canvas.height);
  }, [source, mode, channel, frame, grid]);

  function select(index: number) {
    setPlaying(false);
    setFrame(index);
  }
  function saveFrame() {
    const canvas = document.createElement('canvas');
    const active = generation.current;
    setDownload('saving');
    try {
      canvas.width = cell.width;
      canvas.height = cell.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(source, cell.x, cell.y, cell.width, cell.height, 0, 0, cell.width, cell.height);
      canvas.toBlob((blob) => {
        if (active !== generation.current) return;
        if (!blob) {
          setDownload('error');
          return;
        }
        try {
          downloadLocalBlob(blob, 'frame-' + (frame + 1) + '.png');
          setDownload('ready');
        } catch {
          setDownload('error');
        }
      }, 'image/png');
    } catch {
      setDownload('error');
    } finally {
      canvas.width = canvas.height = 0;
    }
  }
  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Picker<typeof mode>
          label={m.asset_media_view({}, o)}
          value={mode}
          change={(value) => {
            setMode(value);
            setPlaying(false);
          }}
          items={[
            { value: 'image', label: m.asset_media_image({}, o) },
            { value: 'tile', label: m.asset_media_tiles({}, o) },
            { value: 'sprite', label: m.asset_media_sheet({}, o) },
          ]}
        />
        <Picker<Channel>
          label={m.asset_media_channel({}, o)}
          value={channel}
          change={setChannel}
          items={[
            { value: 'rgba', label: 'RGBA' },
            { value: 'r', label: m.asset_media_red({}, o) },
            { value: 'g', label: m.asset_media_green({}, o) },
            { value: 'b', label: m.asset_media_blue({}, o) },
            { value: 'a', label: m.asset_media_alpha({}, o) },
          ]}
        />
        <div className="flex min-h-9 flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {!file && <span>{m.asset_media_moth({}, o)}</span>}
          <span dir="ltr">
            {source.width} × {source.height} px
          </span>
        </div>
      </div>
      <div className={mode === 'sprite' ? 'grid items-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_17rem]' : ''}>
        <Viewport
          key={mode}
          locale={locale}
          source={source}
          tile={mode === 'tile'}
          channel={channel}
          grid={mode === 'sprite' ? grid : undefined}
          frame={frame}
          select={select}
        />
        {mode === 'sprite' && (
          <div className="grid min-w-0 gap-3">
            <div className="grid h-52 place-items-center overflow-hidden rounded-xl" style={checker}>
              <canvas
                aria-label={m.asset_media_frame({}, o)}
                role="img"
                ref={preview}
                className="size-full min-h-0 min-w-0 object-contain [image-rendering:pixelated]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <NumberControl
                label={m.asset_media_cols({}, o)}
                value={grid.columns}
                max={Math.min(128, source.width)}
                change={(columns) => {
                  select(0);
                  setGrid({ ...grid, columns });
                }}
              />
              <NumberControl
                label={m.asset_media_rows({}, o)}
                value={grid.rows}
                max={Math.min(128, source.height)}
                change={(rows) => {
                  select(0);
                  setGrid({ ...grid, rows });
                }}
              />
              <NumberControl label="FPS" value={grid.fps} max={60} change={(fps) => setGrid({ ...grid, fps })} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums">
              <span id={frameLabel}>
                {m.asset_media_frame({}, o)} {frame + 1}/{frames}
              </span>
              <span dir="ltr">
                {cell.width} × {cell.height} px
              </span>
            </div>
            {frames > 1 && (
              <Slider
                value={[frame + 1]}
                min={1}
                max={frames}
                locale={locale}
                thumbProps={{ 'aria-labelledby': frameLabel }}
                onValueChange={(v) => select((Array.isArray(v) ? v[0]! : v) - 1)}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={frames < 2} onClick={() => setPlaying(!playing)}>
                {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
                {playing ? m.asset_media_pause({}, o) : m.asset_media_play({}, o)}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={saveFrame}
                disabled={download === 'saving'}
                className="h-auto min-h-9 max-w-full whitespace-normal"
              >
                <Download aria-hidden />
                {m.asset_media_frame_png({}, o)}
              </Button>
            </div>
            {download === 'error' && <p role="alert">{m.asset_media_save_error({}, o)}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
