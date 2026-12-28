import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { m } from '../paraglide/messages.js';
import { ChosenMemos } from './chosen-memos';
import { memoCapturedAt, type MemoSummary } from './memo';
import { MemoRows } from './memo-list';
import { firstMemos } from './memo-return';
import { WeekPassages } from './memo-week-passages';
import { periodLabel, prepareWeek, weekDraft, weekLimit, weekThrough, type WeekPicks } from './memo-week';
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
  const [picks, setPicks] = useState<WeekPicks>(() => new Map());
  const [editing, edit] = useState<number>();
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const [full, setFull] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const hint = useRef<HTMLSpanElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const passages = useRef<HTMLDetailsElement>(null);
  const selection = useRef<HTMLDetailsElement>(null);
  const generation = useRef(0);
  const transferred = useRef<'draft' | 'tasks' | undefined>(undefined);
  const range = weekThrough(date);
  const label = periodLabel(range, locale);
  const title = m.notes_week_title({ dates: label });
  const selected = new Set(chosen.map((row) => row.memoId));
  const reviewing = result?.state === 'ready';
  const draft = useMemo(
    () => (result?.state === 'ready' ? weekDraft(result.title, result.sources, picks) : undefined),
    [result, picks],
  );
  const picking = reviewing && editing !== undefined;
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
    if (passages.current && draft?.state !== 'ready') passages.current.open = true;
    if (failure && selection.current) selection.current.open = true;
    action.current?.focus({ preventScroll: true });
    hint.current?.scrollIntoView({ block: 'start' });
  }, [result, failure, draft]);

  useLayoutEffect(() => {
    if (editing !== undefined || !returnTo.current) return;
    returnTo.current.focus({ preventScroll: true });
    returnTo.current.scrollIntoView({ block: 'center' });
    returnTo.current = null;
  }, [editing]);

  function close() {
    returnTo.current = null;
    edit(undefined);
    setPicks(new Map());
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
    setPicks(new Map([...picks].filter(([id]) => next.some((row) => row.memoId === id))));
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
    if (stale) {
      choose(rows);
      // Never reuse paragraph positions or restore omitted text on a replacement head.
      if (picks.has(result.latest.memoId)) setPicks(new Map(picks).set(result.latest.memoId, new Set()));
    }
    const token = ++generation.current;
    setFull(false);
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
    if (reviewing && draft?.state === 'ready' && next?.state === 'ready' && onDraft(draft.body)) {
      transferred.current = 'draft';
      close();
      return;
    }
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
          if (next) return;
          if (picking) edit(undefined);
          else close();
        }}
        title={picking ? m.knowledge_clip_choose() : reviewing ? m.notes_week_preview() : title}
        description={
          <span ref={hint} id={hintId} className="block scroll-mt-24">
            {picking
              ? m.notes_week_passage_hint()
              : reviewing
                ? draft?.state === 'ready' && draft.tasks
                  ? m.notes_week_history()
                  : m.notes_week_hint()
                : m.notes_week_scope()}
          </span>
        }
        finalFocus={() =>
          transferred.current === 'draft'
            ? editor()
            : transferred.current === 'tasks'
              ? false
              : (opener.current ?? false)
        }
        closeLabel={picking ? m.action_cancel() : m.editor_workbench_close()}
        className="sm:max-w-2xl"
      >
        {open && (
          <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
            {picking && (
              <WeekPassages
                index={editing}
                source={result.sources[editing]!}
                initial={picks.get(result.sources[editing]!.id)}
                apply={(selected) => {
                  const { id, parts } = result.sources[editing]!;
                  const next = new Map(picks);
                  if (selected.size === parts.length) next.delete(id);
                  else next.set(id, selected);
                  setPicks(next);
                  edit(undefined);
                }}
              />
            )}
            <div hidden={picking}>
              <div className="sticky top-0 z-10 space-y-1 border-b border-border bg-popover py-2">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  {reviewing && !checking ? (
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
                    disabled={
                      (reviewing && (busy || draft?.state !== 'ready')) || !chosen.length || checking || needsRemoval
                    }
                    focusableWhenDisabled
                    onClick={() => void review()}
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
                {draft?.state === 'limit' && <p role="alert">{m.notes_week_limit()}</p>}
                {draft?.state === 'empty' && (
                  <p role="alert">{m.notes_week_passage_changed({ index: draft.index + 1 })}</p>
                )}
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
                <details className="border-b border-border" ref={passages}>
                  <summary className={knowledgeSummary}>{m.knowledge_clip_choose()}</summary>
                  {result.sources.map(({ id, date, parts }, index) => (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={checking}
                      key={id}
                      className={knowledgeControl + ' h-auto w-full flex-wrap justify-between gap-1 py-2'}
                      onClick={(event) => {
                        returnTo.current = event.currentTarget;
                        edit(index);
                      }}
                    >
                      <span>
                        {index + 1} · {date}
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {m.notes_export_count({ count: picks.get(id)?.size ?? parts.length, limit: parts.length })}
                      </span>
                    </Button>
                  ))}
                </details>
              )}
              {draft?.state === 'ready' && (
                <div className="py-2 text-base whitespace-pre-wrap" dir="auto">
                  {draft.text}
                </div>
              )}
            </div>
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
