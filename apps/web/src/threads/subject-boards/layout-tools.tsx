import { boardItemLimit, type BoardLayoutKind, type SubjectBoard } from '@rezics/document';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  Grid3X3,
  ListOrdered,
  Rows3,
  Table2,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { boardNames } from './editor-input';
import { boardCells, stepItems } from './layout-model';
import { destinationName, type Update } from './layout-labels';

const formats = {
  ranking: [ListOrdered, 'bg-amber-100 text-amber-900'],
  tier: [Rows3, 'bg-rose-100 text-rose-900'],
  matrix: [Table2, 'bg-sky-100 text-sky-900'],
  grid: [Grid3X3, 'bg-emerald-100 text-emerald-900'],
} as const;
export function BoardFormats({
  current,
  choose,
}: {
  current?: BoardLayoutKind;
  choose: (kind: BoardLayoutKind) => void;
}) {
  const names = boardNames();
  return (
    <>
      {(Object.keys(formats) as BoardLayoutKind[]).map((kind) => {
        const [Icon, tint] = formats[kind];
        return (
          <Button
            key={kind}
            type="button"
            variant="outline"
            aria-pressed={current ? current === kind : undefined}
            className={
              current
                ? 'h-auto min-h-14 min-w-0 justify-start gap-2 rounded-xl px-2 py-2 text-start whitespace-normal aria-pressed:border-foreground aria-pressed:bg-muted sm:min-h-20 sm:gap-3 sm:px-5'
                : 'h-auto min-h-24 flex-col gap-2 rounded-xl whitespace-normal'
            }
            onClick={() => choose(kind)}
          >
            <span
              aria-hidden
              className={'inline-flex size-8 shrink-0 items-center justify-center rounded-lg sm:size-10 ' + tint}
            >
              <Icon className="size-5 sm:size-6" />
            </span>
            {names[kind]}
          </Button>
        );
      })}
    </>
  );
}

export function TextCandidate({
  board,
  update,
  direct = false,
}: {
  board: SubjectBoard;
  update: Update;
  direct?: boolean;
}) {
  const [text, setText] = useState('');
  const [overflow, setOverflow] = useState(false);
  if (board.items.length >= boardItemLimit)
    return <div role="status">{m.board_layout_limit({ count: boardItemLimit })}</div>;
  function add(value = text) {
    const labels = value
      .split(/\r?\n/u)
      .map((row) => row.trim())
      .filter(Boolean);
    if (!labels.length) return;
    if (labels.length + board.items.length > boardItemLimit || labels.some((row) => row.length > 120)) {
      setOverflow(true);
      return;
    }
    const cell = direct && board.kind === 'ranking' ? 0 : -1;
    update({
      ...board,
      items: [...board.items, ...labels.map((label) => ({ key: crypto.randomUUID(), label, cell }))],
    });
    setText('');
    setOverflow(false);
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        className="min-w-28 flex-1"
        maxLength={120}
        placeholder={direct ? m.rank_add_labels() : m.board_layout_text()}
        aria-label={m.board_layout_text()}
        value={text}
        onChange={(event) => {
          setText(event.currentTarget.value);
          setOverflow(false);
        }}
        onPaste={(event) => {
          if (!direct || text.length) return;
          const content = event.clipboardData.getData('text/plain');
          if (!content.includes('\n') && content.length <= 120) return;
          event.preventDefault();
          if (content.length > 64000) setOverflow(true);
          else add(content);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            add();
          }
        }}
      />
      <Button type="button" variant="outline" disabled={!text.trim()} className="ui-control" onClick={() => add()}>
        {m.board_layout_add_text()}
      </Button>
      {overflow ? (
        <p className="basis-full text-sm" role="alert">
          {m.rank_label_limit({ count: boardItemLimit - board.items.length })}
        </p>
      ) : null}
    </div>
  );
}

export function PlacementTools({
  board,
  selected,
  select,
  move,
  update,
  standalone,
  placementOnly,
  rankFinder,
}: {
  rankFinder?: ReactNode;
  standalone?: boolean;
  board: SubjectBoard;
  selected: ReadonlySet<string>;
  select: (keys: string[]) => void;
  move: (cell: number) => void;
  update: Update;
  placementOnly?: boolean | undefined;
}) {
  const count = selected.size;
  const iconSize = 'ui-touch-target';
  const earlier = m.board_layout_earlier();
  const later = m.board_layout_later();
  const remove = m.board_layout_remove({ count });
  const cancel = m.board_layout_clear();
  const previous = count ? stepItems(board, selected, -1) : null;
  const next = count ? stepItems(board, selected, 1) : null;
  const actions = count
    ? Array.from({ length: boardCells(board) + 1 }, (_, index) => {
        const cell = index - 1;
        const name = destinationName(board, cell);
        return { type: 'item' as const, label: cell < 0 ? name : `${index}. ${name}`, onSelect: () => move(cell) };
      })
    : [];
  return (
    <div
      className={`flex flex-wrap items-center gap-x-1 gap-y-1 bg-background py-1 text-sm ${count ? 'sticky z-20 border-b' : ''} ${standalone ? 'top-[var(--shell-header-height,4rem)]' : 'top-0'}`}
    >
      <span
        className={rankFinder ? 'max-sm:sr-only sm:me-auto' : 'me-auto min-w-0 pe-1 text-muted-foreground'}
        role="status"
      >
        {count ? (
          <>
            {standalone ? (
              <span className="sm:hidden" aria-hidden>
                {count}
              </span>
            ) : null}
            <span className={standalone ? 'max-sm:sr-only' : undefined}>{m.board_layout_selected({ count })}</span>
          </>
        ) : standalone ? (
          <>
            {m.rank_count({ count: board.items.length })}
            <span className="max-sm:hidden"> · {m.board_layout_instructions()}</span>
          </>
        ) : placementOnly ? (
          m.board_rerank_instructions()
        ) : (
          m.board_layout_instructions()
        )}
      </span>
      {count ? (
        <>
          {rankFinder}
          <Menu
            title={m.board_layout_move()}
            trigger={
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={rankFinder ? 'ui-control-sm max-sm:me-auto max-sm:size-11 max-sm:p-0' : 'ui-control-sm'}
              >
                <span className={rankFinder ? 'max-sm:sr-only' : undefined}>{m.board_layout_move()}</span>
                <ChevronDownIcon aria-hidden="true" />
              </Button>
            }
            entries={actions}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={iconSize}
            aria-label={earlier}
            title={earlier}
            disabled={!previous}
            onClick={() => previous && update(previous)}
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={iconSize}
            aria-label={later}
            title={later}
            disabled={!next}
            onClick={() => next && update(next)}
          >
            <ArrowDownIcon aria-hidden="true" />
          </Button>
          {!placementOnly ? (
            <Button
              type="button"
              variant="destructive"
              size="icon-sm"
              className={iconSize}
              aria-label={remove}
              title={remove}
              onClick={() => {
                update({ ...board, items: board.items.filter((item) => !selected.has(item.key)) });
                select([]);
              }}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={iconSize}
            aria-label={cancel}
            title={cancel}
            onClick={() => select([])}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </>
      ) : board.items.length ? (
        <Button
          size="sm"
          variant="ghost"
          type="button"
          className="ui-control-sm"
          onClick={() => select(board.items.map((item) => item.key))}
        >
          {m.board_layout_all()}
        </Button>
      ) : null}
    </div>
  );
}
