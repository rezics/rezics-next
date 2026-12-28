import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import type { WeekSource } from './memo-week';
import { knowledgeControl } from './workspace';

const pageSize = 16;

export function WeekPassages({
  source,
  index,
  initial,
  apply,
}: {
  source: WeekSource;
  index: number;
  initial: Set<number> | undefined;
  apply: (selected: Set<number>) => void;
}) {
  const { date, parts } = source;
  const [selected, select] = useState(() => initial ?? new Set(parts.keys()));
  const [start, move] = useState(0);
  const heading = useRef<HTMLParagraphElement>(null);
  const end = Math.min(parts.length, start + pageSize);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [start]);

  return (
    <>
      <div className="sticky top-0 z-10 border-b border-border bg-popover py-2">
        <p ref={heading} className="scroll-mt-32 font-medium tabular-nums" tabIndex={-1}>
          {index + 1} · {date}
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
          <span role="status" className="text-muted-foreground">
            {m.notes_export_count({ count: selected.size, limit: parts.length })}
          </span>
          <Button type="button" className={knowledgeControl} disabled={!selected.size} onClick={() => apply(selected)}>
            {m.editor_apply()}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl}
          onClick={() => select(selected.size ? new Set() : new Set(parts.keys()))}
        >
          {selected.size ? m.notes_week_passage_clear() : m.knowledge_memo_insert_all()}
        </Button>
        {parts.length > pageSize && (
          <div className="flex items-center gap-2 tabular-nums">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="ui-touch-target"
              aria-label={m.notes_week_passage_prev()}
              disabled={!start}
              onClick={() => move(start - pageSize)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            {start + 1}–{end}
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="ui-touch-target"
              aria-label={m.notes_week_passage_next()}
              disabled={end === parts.length}
              onClick={() => move(end)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        )}
      </div>
      <ol className="divide-y divide-border">
        {parts.slice(start, end).map(({ text }, offset) => {
          const i = start + offset;
          return (
            <li key={i}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3 text-base">
                <Checkbox
                  className="mt-1 scroll-mt-40"
                  checked={selected.has(i)}
                  onCheckedChange={(checked) => {
                    const next = new Set(selected);
                    if (checked) next.add(i);
                    else next.delete(i);
                    select(next);
                  }}
                />
                <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
                <bdi className="min-w-0 whitespace-pre-wrap">{text}</bdi>
              </label>
            </li>
          );
        })}
      </ol>
    </>
  );
}
