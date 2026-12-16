import { Button } from '@rezics/ui/shadcn/button';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Raster } from './source';
import { cellRect, pixelFrame, type Grid, type Pixel } from './sheet';

export type Channel = 'rgba' | 'r' | 'g' | 'b' | 'a';
export const checker = {
  backgroundColor: '#202937',
  backgroundImage: 'conic-gradient(#2b3749 25%, transparent 0 50%, #2b3749 0 75%, transparent 0)',
  backgroundSize: '24px 24px',
};

export function isolateChannel(
  ctx: CanvasRenderingContext2D,
  channel: Channel,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (channel === 'rgba') return;
  const offset = { r: 0, g: 1, b: 2, a: 3 }[channel];
  const pixels = ctx.getImageData(x, y, w, h);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const level = data[i + offset]!;
    data[i] = data[i + 1] = data[i + 2] = level;
    data[i + 3] = 255;
  }
  ctx.putImageData(pixels, x, y);
}

type Props = {
  locale: string;
  source: Raster;
  tile: boolean;
  channel: Channel;
  grid: Grid | undefined;
  frame: number;
  select: (frame: number) => void;
};

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export function Viewport({ locale, source, tile, channel, grid, frame, select }: Props) {
  const opt = { locale: locale as never };
  const view = useRef<HTMLCanvasElement>(null);
  const help = useId();
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>();
  const [sample, setSample] = useState<Pixel>({ x: 0, y: 0 });
  const [picked, setPicked] = useState(false);
  const [rgba, setRgba] = useState<number[]>([]);
  const drag = useRef<{ pointer: number; x: number; y: number; start: Pixel; moved: boolean } | null>(null);
  const tiles = tile ? 3 : 1;
  const fit = Math.min(bounds.width / source.width, bounds.height / source.height) / tiles;
  const scale = zoom ?? fit;
  const width = scale * source.width;
  const height = scale * source.height;
  const maxX = Math.max(0, (width * tiles - bounds.width) / 2);
  const maxY = Math.max(0, (height * tiles - bounds.height) / 2);
  const panX = clamp(pan.x, maxX),
    panY = clamp(pan.y, maxY);
  const left = (bounds.width - width * tiles) / 2 + panX;
  const top = (bounds.height - height * tiles) / 2 + panY;
  const active = grid && cellRect(source, grid, frame);

  useEffect(() => {
    const canvas = view.current!;
    const resize = () => setBounds({ width: canvas.clientWidth, height: canvas.clientHeight });
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => observer.disconnect();
  }, []);

  // Draw only the viewport. A high zoom or 3×3 tile preview never creates a giant canvas.
  useEffect(() => {
    const canvas = view.current!;
    if (!bounds.width || !bounds.height) return;
    const ratio = Math.min(2, window.devicePixelRatio, 1600 / bounds.width, 1000 / bounds.height);
    canvas.width = Math.max(1, Math.round(bounds.width * ratio));
    canvas.height = Math.max(1, Math.round(bounds.height * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = scale < 1;
    const dx = canvas.width / bounds.width,
      dy = canvas.height / bounds.height;
    for (let row = 0; row < tiles; row++)
      for (let col = 0; col < tiles; col++) {
        const x = Math.round((left + col * width) * dx),
          y = Math.round((top + row * height) * dy);
        const w = Math.round((left + (col + 1) * width) * dx) - x,
          h = Math.round((top + (row + 1) * height) * dy) - y;
        if (w && h) ctx.drawImage(source, x, y, w, h);
      }
    const x = Math.max(0, Math.round(left * dx)),
      y = Math.max(0, Math.round(top * dy));
    const w = Math.min(canvas.width, Math.round((left + width * tiles) * dx)) - x;
    const h = Math.min(canvas.height, Math.round((top + height * tiles) * dy)) - y;
    if (w > 0 && h > 0) isolateChannel(ctx, channel, x, y, w, h);
  }, [source, scale, channel, left, top, width, height, bounds, tiles]);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source, sample.x, sample.y, 1, 1, 0, 0, 1, 1);
    setRgba(Array.from(ctx.getImageData(0, 0, 1, 1).data));
    canvas.width = canvas.height = 0;
  }, [source, sample]);

  function magnify(next?: number) {
    setZoom(next);
    if (picked && next && next > scale && !tile) {
      setPan({ x: (source.width / 2 - sample.x - 0.5) * next, y: (source.height / 2 - sample.y - 0.5) * next });
    } else setPan(next && scale ? { x: (panX * next) / scale, y: (panY * next) / scale } : { x: 0, y: 0 });
  }
  function inspect(point: Pixel) {
    setSample(point);
    setPicked(true);
    if (grid) select(pixelFrame(source, grid, point));
  }
  const high = Math.max(64, fit * 2);
  const low = Math.min(1, fit);
  return (
    <div className="min-w-0 space-y-2">
      <div className="relative h-[clamp(14rem,42svh,30rem)] w-full overflow-hidden rounded-xl" style={checker}>
        <canvas
          ref={view}
          tabIndex={0}
          role="group"
          aria-label={m.asset_media_inspect({}, opt)}
          aria-describedby={help}
          className="block size-full outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-white"
          style={{ touchAction: maxX || maxY ? 'none' : 'pan-y', cursor: maxX || maxY ? 'grab' : 'crosshair' }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              pointer: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              start: { x: panX, y: panY },
              moved: false,
            };
          }}
          onPointerMove={(event) => {
            const down = drag.current;
            if (!down || down.pointer !== event.pointerId) return;
            const dx = event.clientX - down.x,
              dy = event.clientY - down.y;
            down.moved ||= Math.hypot(dx, dy) > 4;
            if (down.moved) {
              setPicked(false);
              setPan({ x: clamp(down.start.x + dx, maxX), y: clamp(down.start.y + dy, maxY) });
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onPointerUp={(event) => {
            const down = drag.current;
            if (!down || down.pointer !== event.pointerId) return;
            drag.current = null;
            if (down.moved || scale <= 0) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const x = event.clientX - rect.left - left,
              y = event.clientY - rect.top - top;
            if (x < 0 || x >= width * tiles || y < 0 || y >= height * tiles) return;
            inspect({ x: Math.floor(x / scale) % source.width, y: Math.floor(y / scale) % source.height });
          }}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 10 : 1;
            const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
            const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
            if (!dx && !dy) return;
            event.preventDefault();
            const point = {
              x: Math.max(0, Math.min(source.width - 1, sample.x + dx)),
              y: Math.max(0, Math.min(source.height - 1, sample.y + dy)),
            };
            inspect(point);
            setPan({ x: (source.width / 2 - point.x - 0.5) * scale, y: (source.height / 2 - point.y - 0.5) * scale });
          }}
        />
        {picked && !tile && (
          <div
            aria-hidden
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 border border-white shadow-[0_0_0_1px_#000]"
            style={{
              left: left + (sample.x + 0.5) * scale,
              top: top + (sample.y + 0.5) * scale,
              width: Math.max(8, scale),
              height: Math.max(8, scale),
            }}
          />
        )}
        {grid && active && (
          <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden>
            <g stroke="#fff" strokeWidth={1} strokeOpacity={0.45}>
              {Array.from({ length: grid.columns - 1 }, (_, i) => {
                const x = left + cellRect(source, grid, i + 1).x * scale;
                return <line key={i} x1={x} x2={x} y1={top} y2={top + height} />;
              })}
              {Array.from({ length: grid.rows - 1 }, (_, i) => {
                const y = top + cellRect(source, grid, (i + 1) * grid.columns).y * scale;
                return <line key={i} x1={left} x2={left + width} y1={y} y2={y} />;
              })}
            </g>
            <rect
              x={left + active.x * scale + 1}
              y={top + active.y * scale + 1}
              width={Math.max(1, active.width * scale - 2)}
              height={Math.max(1, active.height * scale - 2)}
              fill="#5eead410"
              stroke="#5eead4"
              strokeWidth={2}
            />
          </svg>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={scale <= low}
            onClick={() => magnify(Math.max(low, scale / 2))}
            aria-label={m.asset_media_zoom_out({}, opt)}
          >
            <ZoomOut aria-hidden />
          </Button>
          <span className="min-w-16 text-center text-sm tabular-nums">{Math.round(scale * 100)}%</span>
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={scale >= high}
            onClick={() => magnify(Math.min(high, scale * 2))}
            aria-label={m.asset_media_zoom_in({}, opt)}
          >
            <ZoomIn aria-hidden />
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => magnify()}>
            {m.asset_media_fit({}, opt)}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => magnify(1)}>
            1:1
          </Button>
        </div>
        <output className="inline-flex items-center gap-2 font-mono text-xs" dir="ltr">
          <span
            className="size-4 rounded border"
            style={{ backgroundColor: rgba.length ? 'rgb(' + rgba.slice(0, 3).join(' ') + ')' : undefined }}
          />
          ({sample.x}, {sample.y}) RGBA {rgba.join(' ')}
        </output>
      </div>
      <p id={help} className="text-xs text-muted-foreground">
        {m.asset_media_sample_help({}, opt)}
      </p>
    </div>
  );
}
