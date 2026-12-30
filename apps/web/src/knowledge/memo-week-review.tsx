import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { shiftDay } from './memo-days';
import { WeekPlanner } from './memo-week-planner';
import { weekPlanCopy } from './memo-week-plan-copy';
import type { WeekPlanInput } from './memo-week-plan';
import { ChosenMemos } from './chosen-memos';
import { memoCapturedAt, type MemoSummary } from './memo';
import { MemoRows } from './memo-list';
import { firstMemos } from './memo-return';
import { WeekPassages, WeekSourceButton, weekToolbar } from './memo-week-passages';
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
  const returnTo = useRef<HTMLElement | null>(null);
  const generation = useRef(0);
  const [planPreview, setPlanPreview] = useState<DocumentSnapshot>();
  const [planning, plan] = useState(false);
  const [updated, markUpdated] = useState<string>();
  const [input, setInput] = useState<WeekPlanInput>({ note: '', chosen: new Set() });
  const copy = weekPlanCopy();
  const protectedPlan = !!input.note || !!input.chosen.size;
  const discard = useRef<() => void>(() => {});
  const { requestDiscard } = useAuthoringDeparture(
    protectedPlan,
    false,
    String(protectedPlan),
    () => discard.current(),
    () => {
      generation.current++;
    },
    undefined,
    {
      title: copy.heading,
      unsaved: copy.discard,
      pending: copy.discard,
      discardTitle: copy.heading,
      discardUnsaved: copy.discard,
      discardAction: m.notes_pause_discard(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
  const [full, setFull] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const hint = useRef<HTMLSpanElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const passages = useRef<HTMLDetailsElement>(null);
  const selection = useRef<HTMLDetailsElement>(null);
  const handoff = useRef(onDraft);
  useLayoutEffect(() => {
    handoff.current = onDraft;
  }, [onDraft]);
  const transferred = useRef<'draft' | 'tasks' | undefined>(undefined);
  const range = weekThrough(date);
  const label = periodLabel(range, locale);
  const title = m.notes_week_title({ dates: label });
  const selected = new Set(chosen.map((row) => row.memoId));
  const reviewing = result?.state === 'ready';
  const draft = useMemo(
    () => (!planning && result?.state === 'ready' ? weekDraft(result.title, result.sources, picks) : undefined),
    [result, picks, planning],
  );
  const picking = reviewing && editing !== undefined;
  const checking = reading !== undefined;
  const inPlan = reviewing && planning;
  const description = inPlan
    ? planPreview
      ? copy.preview
      : copy.choose
    : picking
      ? m.notes_week_passage_hint()
      : !reviewing
        ? m.notes_week_scope()
        : draft?.state === 'ready' && draft.tasks
          ? m.notes_week_history()
          : m.notes_week_hint();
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
    if (!result || inPlan) return;
    if (passages.current && draft?.state !== 'ready') passages.current.open = true;
    if (failure && selection.current) selection.current.open = true;
    action.current?.focus({ preventScroll: true });
    hint.current?.scrollIntoView({ block: 'start' });
  }, [result, failure, draft, inPlan]);

  useLayoutEffect(() => {
    if (editing !== undefined || !returnTo.current) return;
    returnTo.current.focus({ preventScroll: true });
    returnTo.current.scrollIntoView({ block: 'center' });
    returnTo.current = null;
  }, [editing]);

  function leavePlan(proceed: () => void) {
    if (!protectedPlan) return proceed();
    generation.current++;
    setReading(undefined);
    discard.current = () => {
      discard.current = () => {};
      setInput({ note: '', chosen: new Set() });
      proceed();
    };
    requestDiscard(discard.current);
  }

  function close() {
    plan(false);
    markUpdated(undefined);
    discard.current = () => {};
    setInput({ note: '', chosen: new Set() });
    returnTo.current = null;
    edit(undefined);
    setPlanPreview(undefined);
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
    plan(false);
    setInput((previous) => ({
      ...previous,
      chosen: new Set([...previous.chosen].filter((key) => next.some((row) => key.startsWith(row.memoId + '/')))),
    }));
    setPicks(new Map([...picks].filter(([id]) => next.some((row) => row.memoId === id))));
    choose(next);
  }

  function toggle(row: MemoSummary) {
    if (!operations.current() || checking) return;
    if (selected.has(row.memoId)) return change(chosen.filter((item) => item.memoId !== row.memoId));
    if (chosen.length === weekLimit) return setFull(true);
    change([...chosen, row].sort((a, b) => Date.parse(memoCapturedAt(a)) - Date.parse(memoCapturedAt(b))));
  }

  async function review(forPlan: boolean, preview?: DocumentSnapshot) {
    if (
      !chosen.length ||
      (forPlan && busy) ||
      checking ||
      needsRemoval ||
      !operations.current() ||
      !operations.can('read') ||
      !operations.can('create')
    )
      return;
    const body = forPlan ? preview : draft?.state === 'ready' ? draft.body : undefined;
    if (reviewing && (busy || !body)) return;
    plan(forPlan);
    if (forPlan && stale) markUpdated(result.latest.memoId);
    const rows = stale ? chosen.map((row, index) => (index === result.index ? result.latest : row)) : chosen;
    if (stale) {
      choose(rows);
      setInput((previous) => ({
        ...previous,
        chosen: new Set([...previous.chosen].filter((key) => !key.startsWith(result.latest.memoId + '/'))),
      }));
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
      forPlan,
    );
    if (token !== generation.current || !operations.current()) return;
    setReading(undefined);
    if (reviewing && body && next?.state === 'ready' && handoff.current(body)) {
      transferred.current = 'draft';
      close();
      return;
    }
    setPlanPreview(undefined);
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
          else leavePlan(close);
        }}
        title={inPlan ? copy.start : picking ? m.knowledge_clip_choose() : reviewing ? m.notes_week_preview() : title}
        description={
          <span ref={hint} id={hintId} className="block scroll-mt-24">
            {description}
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
            {inPlan && (
              <WeekPlanner
                sources={result.sources}
                title={copy.heading + ' · ' + periodLabel(weekThrough(shiftDay(date, 7)), locale)}
                preview={planPreview}
                show={setPlanPreview}
                input={input}
                change={setInput}
                updated={updated}
                back={() => {
                  setResult(undefined);
                  plan(false);
                  markUpdated(undefined);
                  hint.current?.scrollIntoView({ block: 'start' });
                  action.current?.focus();
                }}
                insert={(body) => void review(true, body)}
                busy={busy}
                reading={reading}
              />
            )}
            <div hidden={picking || inPlan}>
              <div className={weekToolbar + ' space-y-1'}>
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
                    <span role="status" className="text-muted-foreground">
                      {checking
                        ? m.notes_export_checking({ n: reading + 1, count: chosen.length })
                        : m.notes_export_count({ count: chosen.length, limit: weekLimit })}
                    </span>
                  )}
                  {hasTasks && !planning && (
                    <Button
                      type="button"
                      variant="ghost"
                      className={knowledgeControl + ' max-sm:ms-auto'}
                      disabled={checking}
                      onClick={() => {
                        if (!operations.current() || !operations.can('read')) return;
                        leavePlan(() => {
                          transferred.current = 'tasks';
                          onTasks(chosen);
                          close();
                        });
                      }}
                    >
                      {m.notes_unchecked_review()}
                    </Button>
                  )}
                  {(hasTasks || protectedPlan) && !planning && (
                    <Button
                      type="button"
                      variant="outline"
                      className={knowledgeControl + ' max-sm:me-auto'}
                      disabled={busy || checking || needsRemoval || !chosen.length}
                      onClick={() => void review(true)}
                    >
                      {copy.start}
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
                    onClick={() => (planning ? void review(true) : leavePlan(() => void review(false)))}
                  >
                    {reviewing
                      ? m.notes_week_start()
                      : stale
                        ? m.notes_week_latest()
                        : result?.state === 'retry'
                          ? m.knowledge_retry()
                          : planning
                            ? copy.start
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
                    <NativeDisclosureSummary className={knowledgeSummary}>
                      {m.notes_export_selection()}
                    </NativeDisclosureSummary>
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
              {reviewing && !inPlan && (
                <details className="border-b border-border" ref={passages}>
                  <NativeDisclosureSummary className={knowledgeSummary}>
                    {m.knowledge_clip_choose()}
                  </NativeDisclosureSummary>
                  {result.sources.map((source, index) => (
                    <WeekSourceButton
                      key={source.id}
                      source={source}
                      index={index}
                      selected={picks.get(source.id)}
                      disabled={checking}
                      open={(button) => {
                        returnTo.current = button;
                        edit(index);
                      }}
                    />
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
