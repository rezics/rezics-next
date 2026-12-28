import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Slider } from '@rezics/ui/shadcn/slider';
import { Download, Pause, Play } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import type { PreviewReference } from '../catalogue';
import { SheetDetails } from './sheet-details';
import { cellRect, previewSettings, sheetComparison, type ImageSettings } from './sheet';
import { demoSettings, readRaster, releaseRaster, type Raster } from './source';
import { checker, isolateChannel, Viewport, type Channel } from './viewport';

type Props = {
  locale: string;
  file: File | null;
  settings?: ImageSettings | undefined;
  reference?: PreviewReference | undefined;
};

export default function ImageTool({ locale, file, settings, reference }: Props) {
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
  return (
    <Editor
      locale={locale}
      source={result}
      file={file}
      settings={file ? settings : demoSettings}
      reference={file ? reference : undefined}
    />
  );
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

function Editor({ locale, source, settings, file, reference }: Props & { source: Raster }) {
  const record = reference?.tool === 'image' ? reference : undefined;
  const o = { locale: locale as never };
  const [grid, setGrid] = useState(() => previewSettings(source, settings, record));
  const cells = grid.columns * grid.rows;
  const comparison = sheetComparison(source, grid, record);
  const [loopLength, setLoopLength] = useState(cells);
  const preset = comparison.suggestion && loopLength !== comparison.suggestion ? comparison.suggestion : cells;
  const [mode, setMode] = useState<'image' | 'tile' | 'sprite'>(record || cells > 1 ? 'sprite' : 'image');
  const [channel, setChannel] = useState<Channel>('rgba');
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [rowStart, setRowStart] = useState<number>();
  // A three-cell row uses four beats (0, 1, 2, 1). Keep the return beat across pauses and FPS changes.
  const period = rowStart === undefined ? loopLength : 2 * (grid.columns - 1);
  const frame = rowStart === undefined ? step : rowStart + Math.min(step, period - step);
  const [download, setDownload] = useState<'ready' | 'saving' | 'error'>('ready');
  const cell = cellRect(source, grid, frame);
  const preview = useRef<HTMLCanvasElement>(null);
  const frameLabel = useId();
  const rowLoopId = useId();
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
        setStep((previous) => (previous + elapsed) % period);
      }
      id = requestAnimationFrame(advance);
    }
    id = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(id);
  }, [playing, grid.fps, period]);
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

  function select(index: number, row = rowStart !== undefined) {
    setPlaying(false);
    const column = index % grid.columns;
    setRowStart(row ? index - column : undefined);
    setStep(row ? column : index);
  }
  function resize(columns: number, rows: number) {
    if (grid.columns === columns && grid.rows === rows) return;
    select(0, false);
    setLoopLength(columns * rows);
    setGrid({ ...grid, columns, rows });
  }
  function loop(count: number) {
    select(0, false);
    setLoopLength(count);
  }
  function toggle() {
    if (step >= period) setStep(0);
    setPlaying(!playing && period > 1);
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
      <div className={mode === 'sprite' ? 'grid gap-3 @5xl:grid-cols-[2fr_3fr] @5xl:items-start' : ''}>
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
          {(!file || mode !== 'sprite') && (
            <div className="flex min-h-9 flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {!file && <span>{m.asset_media_moth({}, o)}</span>}
              {mode !== 'sprite' && (
                <span dir="ltr">
                  {source.width} × {source.height} px
                </span>
              )}
            </div>
          )}
        </div>
        {mode === 'sprite' && (
          <SheetDetails locale={locale} source={source} grid={grid} record={record} comparison={comparison} />
        )}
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
          <div className="grid min-w-0 gap-2">
            <div className="grid h-44 place-items-center overflow-hidden rounded-xl" style={checker}>
              <canvas
                aria-label={m.asset_media_cell({}, o)}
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
                change={(columns) => resize(columns, grid.rows)}
              />
              <NumberControl
                label={m.asset_media_rows({}, o)}
                value={grid.rows}
                max={Math.min(128, source.height)}
                change={(rows) => resize(grid.columns, rows)}
              />
              <NumberControl
                label={m.asset_media_fps({}, o)}
                value={grid.fps}
                max={60}
                change={(fps) => setGrid({ ...grid, fps })}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums">
              <span id={frameLabel}>
                {m.asset_media_cell({}, o)} {frame + 1}/{cells}
              </span>
              {rowStart === undefined && frame >= loopLength && <span>{m.asset_media_outside({}, o)}</span>}
              <span dir="ltr">
                {cell.width} × {cell.height} px
              </span>
            </div>
            {cells > 1 && (
              <Slider
                value={[frame + 1]}
                min={1}
                max={cells}
                locale={locale}
                thumbProps={{ 'aria-labelledby': frameLabel }}
                // Seeking the currently visible beat (for example, End on the last cell) emits no value change.
                onPointerDownCapture={(event) => {
                  if (event.button === 0) setPlaying(false);
                }}
                onKeyDownCapture={({ key }) => {
                  if (key.startsWith('Arrow') || ['Home', 'End', 'PageUp', 'PageDown'].includes(key)) setPlaying(false);
                }}
                onValueChange={(v) => select((Array.isArray(v) ? v[0]! : v) - 1)}
              />
            )}
            {grid.columns > 1 && (
              <Field orientation="horizontal" className="gap-2">
                <Checkbox
                  id={rowLoopId}
                  checked={rowStart !== undefined}
                  onCheckedChange={(row) => select(frame, row)}
                />
                <FieldLabel htmlFor={rowLoopId} className="min-h-11 cursor-pointer">
                  {m.asset_media_row_loop({}, o)}
                </FieldLabel>
              </Field>
            )}
            {rowStart === undefined && (
              <>
                <div className="flex flex-wrap items-end gap-2">
                  <NumberControl label={m.asset_media_length({}, o)} value={loopLength} max={cells} change={loop} />
                  {preset !== loopLength && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-auto min-h-11 whitespace-normal"
                      onClick={() => loop(preset)}
                    >
                      {preset === cells
                        ? m.asset_media_all({ count: cells }, o)
                        : m.asset_media_first({ count: preset }, o)}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{m.asset_media_order({}, o)}</p>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11" disabled={period === 1 && frame === 0} onClick={toggle}>
                {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
                {playing ? m.asset_media_pause({}, o) : m.asset_media_play({}, o)}
                {rowStart === undefined
                  ? !playing && (loopLength === 1 ? ' 1' : ' 1–' + loopLength)
                  : ` ${rowStart + 1} ↔ ${rowStart + grid.columns}`}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={saveFrame}
                disabled={download === 'saving'}
                className="h-auto min-h-11 max-w-full whitespace-normal"
              >
                <Download aria-hidden />
                {m.asset_media_cell_png({}, o)}
              </Button>
            </div>
            {download === 'error' && <p role="alert">{m.asset_media_save_error({}, o)}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
