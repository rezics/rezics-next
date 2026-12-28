import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ListTodo, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt, type MemoSummary } from './memo';
import type { MemoHit } from './memo-match';
import { taskPageSize, uncheckedPage } from './memo-unchecked';
import { weekLimit } from './memo-week';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

type Choice = {
  row: MemoSummary;
  start: number;
  revision?: number;
  result?: ReturnType<typeof uncheckedPage> | 'retry';
};
type Props = {
  operations: Pick<MemoOperations, 'current' | 'read' | 'can'>;
  enabled: boolean;
  blocked: boolean;
  revision: number;
  formatted: (date: string) => string;
  openId: string | undefined;
  open: (row: MemoSummary, hit: MemoHit) => void;
  returnFocus: () => void;
};

export function useTaskReview({ operations, enabled, blocked, revision, formatted, openId, open, returnFocus }: Props) {
  const [choices, setChoices] = useState<Choice[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const groups = useRef<HTMLOListElement>(null);
  const current = enabled && operations.current() && operations.can('read');
  const pending = choices.find((choice) => choice.revision !== revision);

  const empty = !choices.length;
  // One selected head at a time. A save invalidates all displayed ranges before the next read.
  useEffect(() => {
    if (!current) {
      if (!empty) setChoices([]);
      return;
    }
    if (!pending) return;
    const controller = new AbortController();
    const { row, start } = pending;
    async function inspect() {
      const response = await readWithin(
        (signal) => operations.read({ kind: 'read', memoId: row.memoId, resolveLinks: false }, signal),
        controller.signal,
        20_000,
      ).catch(() => ({ state: 'unavailable' as const }));
      if (controller.signal.aborted) return;
      if (!operations.current() || !operations.can('read') || response.state === 'retired') return setChoices([]);
      const result =
        response.state === 'detail'
          ? uncheckedPage(row, response.detail, start)
          : response.state === 'missing' || response.state === 'stale'
            ? 'missing'
            : 'retry';
      setChoices((list) =>
        list.map((choice) =>
          choice === pending
            ? { row, start: typeof result === 'object' ? result.offset : start, revision, result }
            : choice,
        ),
      );
    }
    void inspect();
    return () => controller.abort();
  }, [pending, revision, current, operations, empty]);

  function choose(rows: MemoSummary[]) {
    if (!current || !operations.current() || rows.length > weekLimit) return;
    setChoices(rows.map((row) => ({ row, start: 0 })));
    reveal();
  }
  function reveal(index?: number) {
    requestAnimationFrame(() => {
      const element = index === undefined ? heading.current : groups.current?.children[index]?.querySelector('h4');
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: 'start' });
    });
  }
  function remove(choice: Choice) {
    setChoices(choices.filter((item) => item !== choice));
    if (choices.length === 1) returnFocus();
    else reveal();
  }
  function action(row: MemoSummary) {
    if (!current || !row.checklist?.open) return null;
    const index = choices.findIndex((item) => item.row.memoId === row.memoId);
    return (
      <Button
        type="button"
        variant="ghost"
        className={knowledgeControl}
        onClick={() => {
          if (!operations.current()) return;
          if (index >= 0) return reveal(index);
          if (choices.length === weekLimit) return reveal();
          setChoices([...choices, { row, start: 0 }]);
          reveal(choices.length || undefined);
        }}
      >
        <ListTodo aria-hidden />
        {index >= 0 ? m.notes_unchecked_view() : choices.length ? m.notes_unchecked_add() : m.notes_unchecked_review()}
      </Button>
    );
  }

  const panel = current && choices.length > 0 && (
    <section className="my-2 border-y border-border py-2 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-36 text-base font-medium lg:scroll-mt-24">
          {m.notes_unchecked_view()}
        </h3>
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl}
          onClick={() => {
            setChoices([]);
            returnFocus();
          }}
        >
          {m.notes_import_clear()}
        </Button>
      </div>
      <p role="status" className="text-muted-foreground">
        {choices.length === weekLimit
          ? m.notes_week_full({ limit: weekLimit })
          : m.notes_export_count({ count: choices.length, limit: weekLimit })}
      </p>
      {blocked && <p>{m.notes_unchecked_busy()}</p>}
      <ol ref={groups} className="divide-y divide-border">
        {choices.map((choice, index) => {
          const { row } = choice;
          const result = choice.revision === revision ? choice.result : undefined;
          const page = typeof result === 'object' ? result : undefined;
          const date = memoCapturedAt(row);
          function load(start: number) {
            if (!operations.current()) return;
            reveal(index);
            setChoices(choices.map((item) => (item === choice ? { row, start } : item)));
          }
          return (
            <li key={row.memoId} className="py-1">
              <div className="flex items-center gap-1">
                <h4
                  tabIndex={-1}
                  aria-current={openId === row.memoId ? 'true' : undefined}
                  className="min-w-0 flex-1 scroll-mt-36 lg:scroll-mt-24"
                >
                  <span className="block text-muted-foreground">
                    {index + 1} · <time dateTime={date}>{formatted(date)}</time>
                  </span>
                  {page && <bdi className="font-medium">{page.title}</bdi>}
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.notes_export_remove({ index: index + 1 })}
                  onClick={() => remove(choice)}
                >
                  <X aria-hidden />
                </Button>
              </div>
              {!result && <p role="status">{m.knowledge_navigation_preparing()}</p>}
              {result === 'retry' && (
                <div role="alert">
                  {m.knowledge_private_unavailable()}{' '}
                  <Button
                    type="button"
                    className={knowledgeControl}
                    variant="outline"
                    onClick={() => load(choice.start)}
                  >
                    {m.knowledge_retry()}
                  </Button>
                </div>
              )}
              {result === 'missing' && <p role="status">{m.knowledge_memo_missing()}</p>}
              {result === 'unsupported' && <p role="status">{m.notes_unchecked_hidden()}</p>}
              {page && (
                <>
                  <p role="status" className="text-muted-foreground">
                    {page.updated && <span className="block">{m.notes_unchecked_changed()}</span>}
                    {page.open
                      ? m.notes_tasks_left({ open: page.open, total: page.total })
                      : page.total
                        ? m.notes_tasks_complete({ total: page.total })
                        : m.notes_unchecked_none()}
                  </p>
                  {page.items.map(({ number, parent, passage }) => {
                    const label = (
                      <>
                        <span className="text-muted-foreground tabular-nums">#{number}</span>
                        <span className="min-w-0 flex-1">
                          {parent && (
                            <span className="block text-muted-foreground">{m.notes_find_task_parent({ parent })}</span>
                          )}
                          <bdi>{passage ? passage.text + passage.after : m.notes_find_inspect()}</bdi>
                        </span>
                      </>
                    );
                    const style =
                      'my-1 flex min-h-12 w-full scroll-mt-32 items-center gap-2 rounded-lg bg-muted px-2 py-2 text-start leading-snug';
                    if (!passage || !operations.can('revise'))
                      return (
                        <p key={number} className={style}>
                          {label}
                        </p>
                      );
                    return (
                      <button
                        key={number}
                        type="button"
                        className={
                          style +
                          ' cursor-pointer hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default'
                        }
                        disabled={blocked}
                        onClick={() => {
                          if (!operations.current() || !operations.can('read') || !operations.can('revise')) return;
                          const { versionId, revisionId } = page;
                          open({ ...row, versionId, revisionId }, { versionId, revisionId, passage });
                        }}
                      >
                        {label}
                        <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
                      </button>
                    );
                  })}
                  {page.open > taskPageSize && (
                    <div className="flex items-center justify-between">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={m.notes_unchecked_previous()}
                        className="ui-touch-target"
                        disabled={!page.offset}
                        onClick={() => load(page.offset - taskPageSize)}
                      >
                        <ChevronLeft aria-hidden className="rtl:rotate-180" />
                      </Button>
                      <bdi dir="ltr">
                        {page.offset + 1}–{page.offset + page.items.length} / {page.open}
                      </bdi>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={m.notes_unchecked_next()}
                        className="ui-touch-target"
                        disabled={page.offset + taskPageSize >= page.open}
                        onClick={() => load(page.offset + taskPageSize)}
                      >
                        <ChevronRight aria-hidden className="rtl:rotate-180" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
  return { choose, panel, action, clear: () => setChoices([]) };
}
