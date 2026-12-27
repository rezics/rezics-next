import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Tags } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { memoTag, validMemoTag, type MemoSummary } from './memo';
import { batchLimit, reviewCurrent, tagChange, writeTags, type BatchRow } from './memo-batch';
import { BatchReview, sourceChoices } from './memo-batch-review';
import { MemoRows } from './memo-list';
import type { MemoPosition } from './memo-return';
import { MemoTagChoices } from './memo-tag-choices';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

type Props = {
  operations: MemoOperations;
  locale: string;
  disabled: boolean;
  openId: string | undefined;
  initial: () => MemoPosition;
  refresh: () => void;
  find: (tag: string) => void;
  results: () => HTMLElement | false;
};

export function MemoTagBatch({ operations, locale, disabled, openId, initial, refresh, find, results }: Props) {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(false);
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [from, setFrom] = useState('');
  const [input, setInput] = useState('');
  const [composing, setComposing] = useState(false);
  const [choices, setChoices] = useState(false);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const address = useRef<MemoPosition | undefined>(undefined);
  const destination = useRef(false);
  const lock = useRef(false);
  const stop = useRef(false);
  const active = useRef(false);
  const current = () => active.current && operations.current() && operations.can('revise');
  const normalized = memoTag(input);
  const to = validMemoTag(normalized) && !composing ? normalized : '';
  const selected = new Set(rows.map((row) => row.memo.memoId));
  const saved = rows.filter((row) => row.state === 'saved').length;
  const uncertain = rows.find((row) => row.retry);
  const ready = to
    ? rows.filter(
        (row) => (!row.state || row.state === 'fresh') && tagChange(row.memo.tags, from || row.replace || '', to).tags,
      )
    : [];
  const issues = rows.filter((row) => row.state && row.state !== 'saved' && row.state !== 'fresh');
  const complete = started && !busy && !issues.length && !ready.length;
  const skipped = rows.length - ready.length - issues.length - saved;
  const protectedNow = open && !complete && (busy || !!uncertain || rows.length > saved);

  const retire = () => {
    active.current = false;
  };
  useLayoutEffect(() => retire, []);
  useAuthoringDeparture(
    protectedNow,
    busy || !!uncertain,
    JSON.stringify([protectedNow, busy, !!uncertain]),
    undefined,
    retire,
    undefined,
    {
      title: m.notes_batch_leave(),
      unsaved: m.notes_batch_discard(),
      pending: m.notes_batch_uncertain(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );

  function focus() {
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'nearest' });
  }
  useLayoutEffect(() => {
    if (open) focus();
  }, [open, review, leaving, started]);

  function close(show = false) {
    if (lock.current || !current()) return;
    retire();
    destination.current = show;
    if (show) find(to);
    else if (started) refresh();
    setRows([]);
    setReview(false);
    setStarted(false);
    setStopped(false);
    setLeaving(false);
    setInput('');
    setFrom('');
    setChoices(false);
    setComposing(false);
    address.current = undefined;
    setOpen(false);
  }

  function changeInput(value: string) {
    setInput(value);
    // A choice to free a slot applies to just the reviewed destination.
    if (rows.some((row) => row.replace)) setRows(rows.map(({ memo }) => ({ memo })));
  }

  function update(row: BatchRow, next?: BatchRow) {
    setRows((old) => old.flatMap((item) => (item === row ? (next ? [next] : []) : [item])));
    if (!next && rows.length === 1) {
      setReview(false);
      setStarted(false);
      setStopped(false);
    }
    if (
      !next &&
      !started &&
      from &&
      !rows.some((item) => item !== row && item.memo.tags.some((tag) => tag.toLowerCase() === from))
    ) {
      setFrom('');
    }
  }
  function pick(memos: MemoSummary[]) {
    if (!current() || lock.current || started) return;
    const eligible = memos.filter((memo) => memo.memoId !== openId);
    const add = eligible.filter((memo) => !selected.has(memo.memoId));
    if (add.length) {
      if (rows.length + add.length <= batchLimit) setRows([...rows, ...add.map((memo) => ({ memo }))]);
    } else setRows(rows.filter((row) => !eligible.some((memo) => memo.memoId === row.memo.memoId)));
    setFrom('');
  }

  function revealIssue() {
    const target = top.current?.parentElement?.querySelector<HTMLElement>('[data-tag-issue]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }

  async function run(action: 'save' | 'read' | 'retry', group: BatchRow[]) {
    if (lock.current || !current() || !group.length || (uncertain && action === 'save')) return;
    const target = action === 'read' && document.activeElement?.closest('li');
    lock.current = true;
    stop.current = false;
    setStopped(false);
    setStarted(true);
    setBusy(true);
    setChoices(false);
    setLeaving(false);
    try {
      for (const row of group) {
        if (!current() || stop.current || row.memo.memoId === openId) break;
        const change = tagChange(row.memo.tags, from || row.replace || '', to);
        if (action !== 'read' && !change.tags) continue;
        const next =
          action === 'read'
            ? await reviewCurrent(operations, row)
            : await writeTags(operations, row, change.tags!, current);
        if (!current()) return;
        update(row, next);
        if (next.retry || next.state === 'failed') break;
      }
    } finally {
      lock.current = false;
      if (current()) {
        setBusy(false);
        if (target)
          requestAnimationFrame(() => {
            if (!current() || !target.isConnected) return;
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'center' });
          });
        else focus();
      }
    }
  }

  const limit = rows.length === batchLimit;
  const title = m.notes_batch_title();
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        className={knowledgeControl}
        variant="ghost"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!operations.current()) return;
          address.current = initial();
          active.current = true;
          destination.current = false;
          setOpen(true);
        }}
      >
        <Tags aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        title={title}
        description={review ? m.notes_batch_scope() : m.notes_batch_choose()}
        className="sm:max-w-2xl"
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => (destination.current ? results() : (trigger.current ?? false))}
        onOpenChange={(next) => {
          if (next || lock.current) return;
          if (protectedNow) setLeaving(true);
          else close();
        }}
      >
        {open && (
          <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
            <div
              ref={top}
              tabIndex={-1}
              className="sticky -top-4 z-10 space-y-1 border-b border-border bg-popover py-2 outline-none md:-top-6"
            >
              {leaving ? (
                <>
                  <p role="alert">{uncertain ? m.notes_batch_uncertain() : m.notes_batch_discard()}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className={knowledgeControl} onClick={() => setLeaving(false)}>
                      {m.editor_cancel()}
                    </Button>
                    <Button variant="ghost" className={knowledgeControl} onClick={() => close()}>
                      {m.notes_import_clear()}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {review && !started && (
                    <Button variant="ghost" className={knowledgeControl} onClick={() => setReview(false)}>
                      <ArrowLeft aria-hidden />
                      {m.notes_week_edit()}
                    </Button>
                  )}
                  <p role="status" className="me-auto text-muted-foreground">
                    {started ? (
                      <>
                        {m.notes_import_saved()} · {saved}/{rows.length}
                        {skipped > 0 && (
                          <>
                            {' '}
                            · {m.notes_import_skipped()} {skipped}
                          </>
                        )}
                      </>
                    ) : (
                      m.notes_export_count({ count: rows.length, limit: batchLimit })
                    )}
                  </p>
                  {!busy && issues.length > 0 && (
                    <Button variant="outline" className={knowledgeControl} onClick={revealIssue}>
                      {m.notes_import_issues({ count: issues.length })}
                    </Button>
                  )}
                  {complete && operations.can('search') && saved > 0 && (
                    <Button className={knowledgeControl} onClick={() => close(true)}>
                      {m.notes_batch_find()}
                    </Button>
                  )}
                  {!review ? (
                    <Button className={knowledgeControl} disabled={!rows.length} onClick={() => setReview(true)}>
                      {m.notes_batch_review()}
                    </Button>
                  ) : busy ? (
                    <Button
                      className={knowledgeControl}
                      variant="outline"
                      disabled={stopped}
                      onClick={() => {
                        stop.current = true;
                        setStopped(true);
                      }}
                    >
                      {m.notes_import_stop()}
                    </Button>
                  ) : (
                    !uncertain &&
                    (!!ready.length || !started) && (
                      <Button
                        className={knowledgeControl}
                        disabled={!ready.length}
                        onClick={() => void run('save', ready)}
                      >
                        {m.notes_batch_save({ count: ready.length })}
                      </Button>
                    )
                  )}
                </div>
              )}
            </div>
            <div inert={leaving} className="min-w-0 space-y-3">
              {!review ? (
                <>
                  {limit && <p role="status">{m.notes_week_full({ limit: batchLimit })}</p>}
                  <MemoRows
                    operations={operations}
                    locale={locale}
                    list={{ kind: 'active' }}
                    selected={selected}
                    initial={address.current!}
                    remember={(position) => {
                      address.current = position;
                    }}
                    select={(row) => {
                      if ('memoId' in row) pick([row]);
                    }}
                    picker={{
                      excluded: openId,
                      disabled: (key) => key === openId || (limit && !selected.has(key)),
                      controls: (items) => {
                        const eligible = items.filter((item) => item.memoId !== openId);
                        const count = eligible.filter((item) => !selected.has(item.memoId)).length;
                        return (
                          eligible.length > 0 && (
                            <Button
                              className={knowledgeControl + ' mb-1'}
                              variant="ghost"
                              disabled={count + rows.length > batchLimit}
                              onClick={() => pick(items)}
                            >
                              {count ? m.notes_batch_page({ count }) : m.notes_import_none()}
                            </Button>
                          )
                        );
                      },
                    }}
                  />
                </>
              ) : (
                <>
                  {!started ? (
                    <>
                      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                        <ChoiceField
                          wrap
                          label={m.notes_batch_replace()}
                          items={sourceChoices(
                            rows.flatMap((row) => row.memo.tags),
                            m.notes_workspace_add(),
                          )}
                          value={from}
                          onValueChange={(value) => {
                            setFrom(value);
                            setRows(rows.map(({ memo }) => ({ memo })));
                          }}
                        />
                        <label className="grid min-w-0 content-end gap-1 font-medium">
                          {m.notes_batch_target()}
                          <Input
                            value={input}
                            autoComplete="off"
                            spellCheck={false}
                            maxLength={96}
                            aria-invalid={!!input && !to && !composing}
                            onCompositionStart={() => setComposing(true)}
                            onCompositionEnd={() => setComposing(false)}
                            onFocus={() => setChoices(true)}
                            onChange={(event) => {
                              changeInput(event.currentTarget.value);
                              setChoices(true);
                            }}
                          />
                        </label>
                      </div>
                      {input && !to && !composing && <p role="alert">{m.notes_workspace_tag_error()}</p>}
                      {choices && operations.can('search') && !composing && (
                        <MemoTagChoices
                          reader={operations}
                          input={input}
                          choose={(label) => {
                            changeInput(label);
                            setChoices(false);
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <bdi>
                          {from
                            ? (rows.flatMap((row) => row.memo.tags).find((label) => label.toLowerCase() === from) ??
                              from)
                            : m.notes_workspace_add()}
                        </bdi>{' '}
                        → <bdi>{to}</bdi>
                      </div>
                      {stopped && <p role="status">{m.notes_import_stopped()}</p>}
                    </>
                  )}
                  <BatchReview
                    rows={rows}
                    locale={locale}
                    from={from}
                    to={to}
                    busy={busy}
                    issue={uncertain ?? issues[0]}
                    update={update}
                    read={(row) => void run('read', [row])}
                    replay={(row) => void run('retry', [row])}
                  />
                </>
              )}
            </div>
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
