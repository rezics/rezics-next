import type { SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { axisLimit, changeDimension, tierPalette, type Axis, type DimensionEdit } from './layout-model';

export type Update = (board: SubjectBoard) => void;
type LabelKind = Axis | 'slots';

function fallback(key: LabelKind, index: number) {
  const number = index + 1;
  return key === 'columns'
    ? m.board_layout_column({ number })
    : key === 'rows'
      ? m.board_layout_row({ number })
      : m.board_layout_slot({ number });
}

export function label(board: SubjectBoard, key: LabelKind, index: number) {
  return board[key][index]?.trim() || fallback(key, index);
}

export function destinationName(board: SubjectBoard, cell: number) {
  if (cell === -1) return m.board_layout_pool();
  if (board.kind === 'ranking') return m.board_layout_ranked();
  if (board.kind === 'tier') return label(board, 'rows', cell);
  if (board.kind === 'grid') return label(board, 'slots', cell);
  const row = Math.floor(cell / board.columns.length);
  return [label(board, 'rows', row), label(board, 'columns', cell % board.columns.length)].join(' · ');
}

export function labelStyle(hex: string) {
  // Choose a readable foreground even when the author picks a dark tier colour.
  const linear = (offset: number) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return { backgroundColor: hex, color: luminance > 0.179 ? '#000' : '#fff' };
}

const actionSize = 'h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';
const iconSize = 'pointer-coarse:size-11';

export function BoardLabel({
  board,
  kind,
  index,
  update,
}: {
  board: SubjectBoard;
  kind: LabelKind;
  index: number;
  update: Update | undefined;
}) {
  const [open, setOpen] = useState(false);
  const color = board.kind === 'tier' ? (board.colors[index] ?? tierPalette[index % tierPalette.length]) : undefined;
  const name = label(board, kind, index);
  const style = color ? labelStyle(color) : undefined;
  const className =
    'flex h-full min-h-10 w-full items-center justify-center gap-1 bg-muted px-1.5 py-2 text-center font-semibold whitespace-normal wrap-anywhere';
  if (!update)
    return (
      <div className={className} style={style}>
        {name}
      </div>
    );
  const editAxis = (edit: DimensionEdit) => {
    if (kind === 'slots') return;
    setOpen(false);
    update(changeDimension(board, kind, index, edit));
  };
  const previous = m.board_layout_earlier();
  const next = m.board_layout_later();
  const edit = m.board_layout_edit({ name });
  const Before = kind === 'rows' ? ArrowUpIcon : ArrowLeftIcon;
  const After = kind === 'rows' ? ArrowDownIcon : ArrowRightIcon;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className={`${className} rounded-none text-inherit hover:brightness-95 focus-visible:ring-inset pointer-coarse:min-h-11`}
            style={style}
            title={edit}
            aria-label={edit}
          />
        }
      >
        <span className="min-w-0">{name}</span>
        <PencilIcon className="size-3 shrink-0 opacity-75" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="max-h-[min(28rem,60dvh)] max-w-[calc(100vw-2rem)] gap-3 overflow-y-auto">
        <PopoverTitle>{fallback(kind, index)}</PopoverTitle>
        <Input
          aria-label={m.board_layout_label()}
          maxLength={120}
          placeholder={fallback(kind, index)}
          value={board[kind][index] ?? ''}
          onChange={(event) => {
            const length = kind === 'slots' ? board.rows.length * board.columns.length : board[kind].length;
            const labels = Array.from({ length }, (_, i) => board[kind][i] ?? '');
            labels[index] = event.currentTarget.value;
            update({ ...board, [kind]: labels });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              setOpen(false);
            }
          }}
        />
        {color ? (
          <label className="flex items-center justify-between gap-3 text-sm">
            {m.board_layout_color()}
            <Input
              type="color"
              className="w-16 cursor-pointer rounded-md p-0.5 pointer-coarse:min-h-11"
              value={color}
              onChange={(event) => {
                const colors = board.rows.map((_, i) => board.colors[i] ?? tierPalette[i % tierPalette.length]!);
                colors[index] = event.currentTarget.value;
                update({ ...board, colors });
              }}
            />
          </label>
        ) : null}
        {kind !== 'slots' ? (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={previous}
                title={previous}
                className={iconSize}
                disabled={index === 0}
                onClick={() => editAxis('earlier')}
              >
                <Before aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={next}
                title={next}
                className={iconSize}
                disabled={index === board[kind].length - 1}
                onClick={() => editAxis('later')}
              >
                <After aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className={actionSize}
                disabled={board[kind].length <= 1}
                onClick={() => editAxis('remove')}
              >
                <Trash2Icon aria-hidden="true" />
                {kind === 'rows' ? m.board_layout_remove_row() : m.board_layout_remove_column()}
              </Button>
            </div>
            <div className="text-xs text-muted-foreground">{m.board_layout_recover()}</div>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export function Dimensions({ board, update }: { board: SubjectBoard; update: Update }) {
  if (board.kind === 'ranking') return null;
  const options = (axis: Axis) => {
    const length = board[axis].length;
    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={actionSize}
          disabled={length >= axisLimit[axis]}
          onClick={() => update(changeDimension(board, axis, length, 'append'))}
        >
          {axis === 'rows' ? m.board_layout_add_row() : m.board_layout_add_column()}
        </Button>
        {board.kind === 'grid' ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={actionSize}
            disabled={length <= 1}
            onClick={() => update(changeDimension(board, axis, length - 1, 'remove'))}
          >
            {axis === 'rows' ? m.board_layout_remove_last_row() : m.board_layout_remove_last_column()}
          </Button>
        ) : null}
      </>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {options('rows')}
      {board.kind !== 'tier' ? options('columns') : null}
      {board.kind === 'grid' ? (
        <div className="basis-full text-xs text-muted-foreground">{m.board_layout_recover()}</div>
      ) : null}
    </div>
  );
}
