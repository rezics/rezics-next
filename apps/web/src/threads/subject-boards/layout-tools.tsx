import { boardItemLimit, type SubjectBoard } from '@rezics/document';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, Trash2Icon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { boardCells, stepItems } from './layout-model';
import { destinationName, type Update } from './layout-labels';

export function TextCandidate({ board, update }: { board: SubjectBoard; update: Update }) {
  const [text, setText] = useState('');
  if (board.items.length >= boardItemLimit)
    return <div role="status">{m.board_layout_limit({ count: boardItemLimit })}</div>;
  function add() {
    const label = text.trim();
    if (!label) return;
    update({ ...board, items: [...board.items, { key: crypto.randomUUID(), label, cell: -1 }] });
    setText('');
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        className="min-w-28 flex-1 pointer-coarse:min-h-11"
        maxLength={120}
        placeholder={m.board_layout_text()}
        aria-label={m.board_layout_text()}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            add();
          }
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={!text.trim()}
        className="h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
        onClick={add}
      >
        {m.board_layout_add_text()}
      </Button>
    </div>
  );
}

export function PlacementTools({
  board,
  selected,
  select,
  move,
  update,
}: {
  board: SubjectBoard;
  selected: ReadonlySet<string>;
  select: (keys: string[]) => void;
  move: (cell: number) => void;
  update: Update;
}) {
  const count = selected.size;
  const iconSize = 'pointer-coarse:size-11';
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
      className={`flex flex-wrap items-center gap-x-1 gap-y-1 bg-background py-1 text-sm ${count ? 'sticky top-0 z-20 border-b' : ''}`}
    >
      <span className="me-auto min-w-0 pe-1 text-muted-foreground" role="status">
        {count ? m.board_layout_selected({ count }) : m.board_layout_instructions()}
      </span>
      {count ? (
        <>
          <Menu
            title={m.board_layout_move()}
            trigger={
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
              >
                {m.board_layout_move()}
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
          className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
          onClick={() => select(board.items.map((item) => item.key))}
        >
          {m.board_layout_all()}
        </Button>
      ) : null}
    </div>
  );
}
