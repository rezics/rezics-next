import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { m } from '../paraglide/messages.js';
import { ChosenMemos } from './chosen-memos';
import { memoCapturedAt, type MemoSummary } from './memo';
import { MemoRows } from './memo-list';
import { firstMemos } from './memo-return';
import { periodLabel, prepareWeek, weekLimit, weekThrough } from './memo-week';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl, knowledgeSummary } from './workspace';

type Props = {
  locale: string;
  date: string;
  operations: MemoOperations;
  busy: boolean;
  editor: () => HTMLElement | false;
  onTasks: (rows: MemoSummary[]) => void;
  onDraft: (body: DocumentSnapshot) => boolean;
};

type Result = NonNullable<Awaited<ReturnType<typeof prepareWeek>>>;

function issue(result: Exclude<Result, { state: 'ready' }>) {
  if (result.state === 'limit') return m.notes_week_limit();
  const index = result.index + 1;
  switch (result.state) {
    case 'missing':
      return m.notes_export_missing({ index });
    case 'stale':
      return m.notes_export_changed({ index });
    case 'unsupported':
      return m.notes_week_unsupported({ index });
    case 'retry':
      return m.notes_export_retry({ index });
  }
}

export function MemoWeekReview({ date, locale, operations, busy, editor, onTasks, onDraft }: Props) {
  const [open, setOpen] = useState(false);
  const [chosen, choose] = useState<MemoSummary[]>([]);
  const [reading, setReading] = useState<number>();
  const [result, setResult] = useState<Result>();
  const [full, setFull] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const hint = useRef<HTMLSpanElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const selection = useRef<HTMLDetailsElement>(null);
  const generation = useRef(0);
  const transferred = useRef<'draft' | 'tasks' | undefined>(undefined);
  const range = weekThrough(date);
  const label = periodLabel(range, locale);
  const title = m.notes_week_title({ dates: label });
  const selected = new Set(chosen.map((row) => row.memoId));
  const reviewing = result?.state === 'ready';
  const checking = reading !== undefined;
  const hasTasks = !reviewing && chosen.some((row) => row.checklist?.open);
  const failure = result && !reviewing ? issue(result) : undefined;
  const stale = result?.state === 'stale';
  const needsRemoval = result?.state === 'limit' || result?.state === 'missing' || result?.state === 'unsupported';

  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (!result) return;
    if (failure && selection.current) selection.current.open = true;
    action.current?.focus({ preventScroll: true });
    hint.current?.scrollIntoView({ block: 'start' });
  }, [result, failure]);

  function close() {
    generation.current++;
    setOpen(false);
    choose([]);
    setReading(undefined);
    setResult(undefined);
    setFull(false);
  }

  function change(next: MemoSummary[]) {
    setFull(false);
    setResult(undefined);
    choose(next);
  }

  function toggle(row: MemoSummary) {
    if (!operations.current() || checking) return;
    if (selected.has(row.memoId)) return change(chosen.filter((item) => item.memoId !== row.memoId));
    if (chosen.length === weekLimit) return setFull(true);
    change([...chosen, row].sort((a, b) => Date.parse(memoCapturedAt(a)) - Date.parse(memoCapturedAt(b))));
  }

  async function review() {
    if (!chosen.length || checking || needsRemoval || !operations.current()) return;
    const rows = stale ? chosen.map((row, index) => (index === result.index ? result.latest : row)) : chosen;
    if (stale) choose(rows);
    const token = ++generation.current;
    setFull(false);
    setResult(undefined);
    const next = await prepareWeek(
      rows,
      title,
      locale,
      {
        read: operations.read,
        current: () => token === generation.current && operations.current(),
      },
      setReading,
      { done: m.notes_week_done(), open: m.notes_week_open() },
    );
    if (token !== generation.current || !operations.current()) return;
    setReading(undefined);
    setResult(next);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={knowledgeControl + ' px-2'}
        ref={opener}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!operations.current()) return;
          transferred.current = undefined;
          setOpen(true);
        }}
      >
        {m.notes_week_review()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={reviewing ? m.notes_week_preview() : title}
        description={
          <span ref={hint} id={hintId} className="block scroll-mt-24">
            {reviewing ? (result.tasks ? m.notes_week_history() : m.notes_week_hint()) : m.notes_week_scope()}
          </span>
        }
        finalFocus={() =>
          transferred.current === 'draft'
            ? editor()
            : transferred.current === 'tasks'
              ? false
              : (opener.current ?? false)
        }
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-2xl"
      >
        {open && (
          <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
            <div className="sticky top-0 z-10 space-y-1 border-b border-border bg-popover py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                {reviewing ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className={knowledgeControl}
                    onClick={() => {
                      setResult(undefined);
                      action.current?.focus();
                    }}
                  >
                    {m.notes_week_edit()}
                  </Button>
                ) : (
                  <span
                    role="status"
                    className={hasTasks ? 'text-muted-foreground max-sm:basis-full' : 'text-muted-foreground'}
                  >
                    {checking
                      ? m.notes_export_checking({ n: reading + 1, count: chosen.length })
                      : m.notes_export_count({ count: chosen.length, limit: weekLimit })}
                  </span>
                )}
                {hasTasks && (
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    disabled={checking}
                    onClick={() => {
                      if (!operations.current() || !operations.can('read')) return;
                      transferred.current = 'tasks';
                      onTasks(chosen);
                      close();
                    }}
                  >
                    {m.notes_unchecked_review()}
                  </Button>
                )}
                <Button
                  type="button"
                  ref={action}
                  aria-describedby={reviewing ? hintId : undefined}
                  className={knowledgeControl + ' aria-disabled:opacity-50'}
                  disabled={(reviewing && busy) || !chosen.length || checking || needsRemoval}
                  focusableWhenDisabled
                  onClick={() => {
                    if (!reviewing) return void review();
                    if (!operations.current() || !onDraft(result.body)) return;
                    transferred.current = 'draft';
                    close();
                  }}
                >
                  {reviewing
                    ? m.notes_week_start()
                    : stale
                      ? m.notes_week_latest()
                      : result?.state === 'retry'
                        ? m.knowledge_retry()
                        : m.notes_week_preview()}
                </Button>
              </div>
              {busy && <p role="status">{m.notes_week_busy()}</p>}
              {(failure || full) && <p role="alert">{failure ?? m.notes_week_full({ limit: weekLimit })}</p>}
            </div>
            <div hidden={reviewing}>
              {chosen.length > 0 && (
                <details ref={selection} className="border-b border-border">
                  <summary className={knowledgeSummary}>{m.notes_export_selection()}</summary>
                  <ChosenMemos
                    chosen={chosen}
                    locale={locale}
                    remove={
                      checking
                        ? undefined
                        : (id) => {
                            if (chosen.length === 1) action.current?.focus();
                            else selection.current?.querySelector('summary')?.focus();
                            change(chosen.filter((item) => item.memoId !== id));
                          }
                    }
                  />
                </details>
              )}
              <MemoRows
                locale={locale}
                operations={operations}
                list={{ kind: 'active' }}
                initial={firstMemos(range)}
                week
                selected={selected}
                disabled={checking}
                select={(row) => {
                  if ('memoId' in row) toggle(row);
                }}
              />
            </div>
            {reviewing && (
              <div className="py-2 text-base whitespace-pre-wrap" dir="auto">
                {result.text}
              </div>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
