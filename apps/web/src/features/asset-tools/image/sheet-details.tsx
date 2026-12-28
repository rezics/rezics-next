import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { tightCellSize } from '../../catalogue/asset-grid';
import type { SpriteReference } from '../selection';
import type { Grid, Size, sheetComparison } from './sheet';

type Props = {
  locale: string;
  source: Size;
  grid: Grid;
  record: SpriteReference | undefined;
  comparison: ReturnType<typeof sheetComparison>;
};

export function SheetDetails({ locale, source, grid, record, comparison }: Props) {
  const o = { locale: locale as never };
  const { uneven, sizeChanged, gridChanged } = comparison;
  function dimensions(width?: number, height?: number, columns?: number, rows?: number) {
    const parts: string[] = [];
    if (width || height) parts.push(`${width ?? '—'} × ${height ?? '—'} px`);
    if (columns === 1 && rows === 1) return [...parts, '1 × 1'].join(' · ');
    if (columns && rows && Number.isSafeInteger(columns * rows))
      parts.push(m.asset_inspect_cells({ columns, rows, count: columns * rows }, o));
    else if (columns || rows) {
      if (columns) parts.push(m.asset_media_cols({}, o) + ' ' + columns);
      if (rows) parts.push(m.asset_media_rows({}, o) + ' ' + rows);
    }
    const cell = width && height && columns && rows && tightCellSize(width, height, columns, rows);
    if (cell) parts.push(m.asset_media_per_cell({ width: cell.cellWidth, height: cell.cellHeight }, o));
    return parts.join(' · ');
  }
  return (
    <div className="@container min-w-0 space-y-1 text-sm tabular-nums wrap-anywhere">
      <div className={record ? 'grid gap-x-4 gap-y-1 @xl:grid-cols-2' : ''}>
        {record && (
          <div>
            <strong className="font-medium">
              {m.asset_media_record({}, o)}
              {record.title.text && (
                <>
                  {' '}
                  · <bdi lang={record.title.lang}>{record.title.text}</bdi>
                </>
              )}
              {record.version && (
                <>
                  {' '}
                  · <bdi>{record.version}</bdi>
                </>
              )}
            </strong>
            <p>{dimensions(record.width, record.height, record.columns, record.rows)}</p>
            <p>
              {[
                record.frameCount && m.asset_media_frames({ count: record.frameCount }, o),
                record.fps && record.fps + ' fps',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        )}
        <div>
          {record && <strong className="font-medium">{m.asset_media_local({}, o)}</strong>}
          <p>{dimensions(source.width, source.height, grid.columns, grid.rows)}</p>
        </div>
      </div>
      {(sizeChanged || gridChanged || uneven) && (
        <p className="flex gap-1.5 font-medium" role="status">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {[
            sizeChanged && m.asset_media_size_changed({}, o),
            gridChanged && m.asset_media_grid_changed({}, o),
            uneven && m.asset_media_uneven({}, o),
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{m.asset_media_padding({}, o)}</p>
    </div>
  );
}

export function CellPosition({
  locale,
  frame,
  cells,
  cell,
  outside,
  frameLabel,
  pause,
  select,
}: {
  locale: string;
  frame: number;
  cells: number;
  cell: Size;
  outside: boolean;
  frameLabel: string;
  pause: () => void;
  select: (frame: number) => void;
}) {
  const o = { locale: locale as never };
  // Committing a prefix while typing a longer index can silently select an unrelated image.
  const [draft, setDraft] = useState<string>();
  const cleaned = draft && draft.length > 32 ? '' : draft?.normalize('NFKC').trim();
  const invalid = cleaned !== undefined && (!/^\d+$/.test(cleaned) || Number(cleaned) >= cells);
  const position = (
    <span className="flex flex-wrap gap-x-3 text-sm font-normal tabular-nums">
      <span id={frameLabel}>
        {m.asset_media_cell({}, o)} {frame + 1}/{cells}
      </span>
      <span dir="ltr">
        {cell.width} × {cell.height} px
      </span>
      {outside && <span>{m.asset_media_outside({}, o)}</span>}
    </span>
  );
  if (cells === 1) return position;
  return (
    <NativeDisclosure
      label={
        <span className="flex flex-1 flex-wrap justify-between gap-2">
          {position}
          <span>{m.asset_media_index_find({}, o)}</span>
        </span>
      }
    >
      <label className="flex flex-wrap items-center gap-2">
        {m.asset_media_index({ last: cells - 1 }, o)}
        <Input
          className="w-24 tabular-nums"
          autoComplete="off"
          inputMode="numeric"
          value={draft ?? String(frame)}
          aria-invalid={invalid}
          onFocus={(event) => {
            pause();
            event.currentTarget.select();
          }}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape' && draft !== undefined) {
              event.preventDefault();
              event.stopPropagation();
              setDraft(undefined);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              if (invalid) event.currentTarget.select();
              else event.currentTarget.blur();
            }
          }}
          onBlur={() => {
            if (cleaned !== undefined && !invalid) select(Number(cleaned));
            setDraft(undefined);
          }}
        />
      </label>
      {invalid && (
        <p role="status" className="text-destructive">
          {m.editor_preferences_invalid_integer({ min: 0, max: cells - 1 }, o)}
        </p>
      )}
    </NativeDisclosure>
  );
}
