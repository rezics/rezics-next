import type { BoardItem } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Undo2 } from 'lucide-react';
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';

type Props = {
  item: BoardItem;
  ranked: BoardItem[];
  pool: BoardItem[];
  renderItem: (item: BoardItem) => ReactNode;
  place: (before: BoardItem | undefined) => void;
};

export function RankFinder({ selected, ...props }: Props & { selected: RefObject<HTMLButtonElement | null> }) {
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<boolean>();
  // The dialog may restore focus after its close callback. Keep the destination until the next visit.
  const result = useRef<{ before: BoardItem | undefined } | null>(null);
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="secondary"
        className="ui-control-sm"
        aria-haspopup="dialog"
        onClick={() => {
          result.current = null;
          setOpen(true);
        }}
      >
        {m.rank_find_action()}
      </Button>
      {open !== undefined ? (
        <ResponsiveDialog
          open={open}
          title={m.rank_find_action()}
          description={m.rank_find_help()}
          closeLabel={m.post_sections_close()}
          finalFocus={() => (result.current ? selected.current : opener.current) ?? false}
          onOpenChange={setOpen}
          onOpenChangeComplete={(next) => {
            if (next) return;
            setOpen(undefined);
            if (result.current) props.place(result.current.before);
          }}
        >
          <RankChoices
            {...props}
            close={() => setOpen(false)}
            place={(before) => {
              result.current = { before };
              setOpen(false);
            }}
          />
        </ResponsiveDialog>
      ) : null}
    </>
  );
}

// Inclusive, zero-based insertion slots in the order with just this occurrence removed.
type Range = { low: number; high: number };

export function RankChoices({ item, ranked, pool, renderItem, place, close }: Props & { close: () => void }) {
  const others = ranked.filter((entry) => entry !== item);
  const max = others.length + 1;
  const [choices, setChoices] = useState<Range[]>([]);
  const [exact, setExact] = useState('');
  const { low, high } = choices.at(-1) ?? { low: 0, high: others.length };
  const middle = Math.floor((low + high) / 2);
  const done = low === high;
  const rank = low + 1;
  const first = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (done ? preview : first).current?.focus();
  }, [choices, done]);

  function choose(range: Range) {
    setChoices([...choices, range]);
    setExact('');
  }

  function row(entry: BoardItem, number: number | string) {
    return (
      <>
        <span className="min-w-10 shrink-0 text-center font-semibold tabular-nums">{number}</span>
        <span className="min-w-0 wrap-anywhere">{renderItem(entry)}</span>
      </>
    );
  }

  const source = ranked.indexOf(item);
  const current = source < 0 ? m.board_layout_pool() + ' ' + (pool.indexOf(item) + 1) : '#' + (source + 1);
  const option = 'h-auto min-h-16 min-w-0 justify-start rounded-xl p-3 text-start text-base whitespace-normal';
  const line = 'flex min-h-12 min-w-0 items-center gap-2 rounded-lg px-3 py-2';
  return (
    <div className="grid min-w-0 gap-3">
      {done ? (
        <div ref={preview} tabIndex={-1} className="grid min-w-0 gap-1 outline-none">
          <h3 className="font-semibold">
            {source === low ? m.rank_find_same({ rank }) : m.rank_find_result({ rank })}
          </h3>
          {low > 0 ? <div className={line}>{row(others[low - 1]!, low)}</div> : null}
          <div className={line + ' bg-primary/10 ring-1 ring-primary ring-inset'}>{row(item, rank)}</div>
          {others[low] ? <div className={line}>{row(others[low], rank + 1)}</div> : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <h3 className="font-semibold">{m.rank_find_question()}</h3>
            <span role="status" className="text-sm text-muted-foreground tabular-nums">
              {m.rank_find_range({ low: rank, high: high + 1 })}
            </span>
          </div>
          <Button
            ref={first}
            type="button"
            variant="outline"
            className={option}
            onClick={() => choose({ low, high: middle })}
          >
            {row(item, current)}
          </Button>
          <Button
            type="button"
            variant="outline"
            aria-live="polite"
            aria-atomic="true"
            className={option}
            onClick={() => choose({ low: middle + 1, high })}
          >
            {row(others[middle]!, '#' + (ranked.indexOf(others[middle]!) + 1))}
          </Button>
          <form
            className="flex flex-wrap items-end gap-2 border-t pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              const index = Number(exact) - 1;
              if (Number.isInteger(index) && index >= 0 && index < max) choose({ low: index, high: index });
            }}
          >
            <label className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
              {m.rank_find_exact({ max })}
              <Input
                className="w-20"
                type="number"
                min={1}
                max={max}
                inputMode="numeric"
                required
                value={exact}
                onChange={(event) => setExact(event.currentTarget.value)}
              />
            </label>
            <Button type="submit" variant="outline" className="ui-control" disabled={!exact}>
              {m.authored_preview_step()}
            </Button>
          </form>
        </>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={!choices.length}
          className="ui-control"
          onClick={() => setChoices(choices.slice(0, -1))}
        >
          <Undo2 aria-hidden />
          {m.rank_find_undo()}
        </Button>
        {done ? (
          <Button type="button" className="ui-control" onClick={source === low ? close : () => place(others[low])}>
            {source === low ? m.library_selection_review_close() : m.rank_find_apply({ rank })}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
