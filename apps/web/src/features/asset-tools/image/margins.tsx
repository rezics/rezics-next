import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Pixel } from './sheet';
import type { Raster } from './source';

type Edges = { left: Pixel; right: Pixel; top: Pixel; bottom: Pixel };

// Read native pixels before fitting. One nonzero sample can vanish when the image shrinks.
async function measure(source: Raster, signal: AbortSignal) {
  const { width, height } = source;
  const strip = document.createElement('canvas');
  strip.width = width;
  strip.height = Math.min(height, Math.floor(262_144 / width));
  let edges: Edges | null = null;
  try {
    const ctx = strip.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');
    for (let start = 0; start < height; start += strip.height) {
      if (start) await new Promise<void>((resume) => window.setTimeout(resume, 0));
      signal.throwIfAborted();
      const rows = Math.min(strip.height, height - start);
      ctx.clearRect(0, 0, width, rows);
      ctx.drawImage(source, 0, start, width, rows, 0, 0, width, rows);
      const { data } = ctx.getImageData(0, 0, width, rows);
      if (ctx.isContextLost?.()) throw new Error('Canvas unavailable');
      for (let row = 0; row < rows; row++) {
        const offset = row * width * 4 + 3;
        let first = 0;
        while (first < width && !data[offset + first * 4]) first++;
        if (first === width) continue;
        let last = width - 1;
        while (last > first && !data[offset + last * 4]) last--;
        const y = start + row;
        const left = { x: first, y };
        const right = { x: last, y };
        if (!edges) edges = { left, right, top: left, bottom: left };
        if (first < edges.left.x) edges.left = left;
        if (last > edges.right.x) edges.right = right;
        edges.bottom = left;
      }
    }
    return edges;
  } finally {
    strip.width = strip.height = 0;
  }
}

type Props = { locale: string; source: Raster; inspect: (point: Pixel) => void };

export function TransparentMargins(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure
      label={m.asset_media_margins({}, { locale: props.locale as never })}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <Measurements {...props} />}
    </NativeDisclosure>
  );
}

function Measurements({ locale, source, inspect }: Props) {
  const opt = { locale: locale as never };
  const [edges, setEdges] = useState<Edges | null | 'error'>();
  useEffect(() => {
    const request = new AbortController();
    void measure(source, request.signal).then(
      (result) => {
        if (!request.signal.aborted) setEdges(result);
      },
      () => {
        if (!request.signal.aborted) setEdges('error');
      },
    );
    return () => request.abort();
  }, [source]);

  if (edges === undefined) return <p role="status">{m.asset_media_margins_loading({}, opt)}</p>;
  if (edges === 'error') return <p role="alert">{m.asset_media_margins_error({}, opt)}</p>;
  if (!edges) return <p role="status">{m.asset_media_margins_empty({}, opt)}</p>;
  const sides = [
    [edges.left, m.asset_media_margins_left({ count: edges.left.x }, opt)],
    [edges.right, m.asset_media_margins_right({ count: source.width - 1 - edges.right.x }, opt)],
    [edges.top, m.asset_media_margins_top({ count: edges.top.y }, opt)],
    [edges.bottom, m.asset_media_margins_bottom({ count: source.height - 1 - edges.bottom.y }, opt)],
  ] as const;
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground">{m.asset_media_margins_help({}, opt)}</p>
      <div className="grid max-w-2xl grid-cols-2 gap-2 @2xl:grid-cols-4">
        {sides.map(([point, label]) => (
          <Button
            key={label}
            variant="outline"
            type="button"
            className="h-auto min-h-9 py-1 tabular-nums whitespace-normal"
            onClick={() => inspect(point)}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
