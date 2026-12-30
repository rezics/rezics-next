import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown, ArrowUp, Check, NotebookPen, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { ChosenMemos } from './chosen-memos';
import { firstPageLimit, readPageMemos, type MemoSection } from './first-page-blocks';
import { firstPageCopy } from './first-page-copy';
import type { MemoReceipt } from './memo';
import type { MemoSelection } from './memo-export';
import { MemoCaptureTimes, MemoRows, memoDate } from './memo-list';
import type { MemoPosition } from './memo-return';
import type { NotebookMemoReader } from './memo-source';
import { weekToolbar } from './memo-week-passages';
import { knowledgeControl, knowledgeSummary } from './workspace';

type Failure = Exclude<Awaited<ReturnType<typeof readPageMemos>>, undefined | { state: 'ready' | 'retired' }>;
type Issue = 'draft' | 'large' | 'location' | 'shared' | 'failed';
type Props = {
  locale: string;
  reader: NotebookMemoReader;
  origin?: MemoReceipt | undefined;
  editor: () => HTMLElement | false;
  draft: DocumentSnapshot;
  disabled: boolean;
  retire: () => void;
  checkLocation?: (() => Promise<Issue | undefined>) | undefined;
  append: (body: DocumentSnapshot, last: string) => Issue | undefined;
};

export function FirstPageMemos({
  locale,
  reader,
  origin,
  editor,
  draft,
  disabled,
  retire,
  checkLocation,
  append,
}: Props) {
  const copy = firstPageCopy(locale);
  const [open, setOpen] = useState(false);
  const [chosen, choose] = useState<MemoSelection[]>([]);
  const [review, setReview] = useState<MemoSection[]>();
  const [problem, report] = useState<Failure | Issue>();
  const [checking, progress] = useState<number>();
  const [position, remember] = useState<MemoPosition>();
  const [addedId, setAddedId] = useState<string>();
  const added = !!addedId && addedId === draft.doc.content?.at(-1)?.attrs?.id;
  const applied = useRef(false);
  const [reload, refresh] = useState(0);
  const ticket = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const busy = checking !== undefined;
  const initial = origin && !added ? origin : undefined;
  const title = initial ? m.notes_workspace_develop_review() : copy.add;
  const selected = new Set(chosen.map((row) => row.memoId));

  useLayoutEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (!open || busy || (!problem && !review)) return;
    action.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [open, busy, problem, !!review]);

  function close() {
    ticket.current++;
    setOpen(false);
    report(undefined);
    progress(undefined);
    setReview(undefined);
    choose([]);
  }

  function change(items: MemoSelection[]) {
    choose(items);
    report(undefined);
    setReview(undefined);
  }

  function order(items: MemoSection[]) {
    choose(items.map((item) => item.selection));
    setReview(items.length ? items : undefined);
    report(undefined);
  }

  async function read(rows: readonly MemoReceipt[], confirming = false) {
    const request = ++ticket.current;
    const current = () => request === ticket.current && reader.current();
    if (!rows.length || !current()) return;
    progress(0);
    report(undefined);
    if (confirming && checkLocation) {
      const issue = await checkLocation().catch(() => 'failed' as const);
      if (!current()) return;
      if (issue) {
        progress(undefined);
        report(issue);
        return;
      }
    }
    const result = await readPageMemos(rows, reader, current, progress, confirming ? review : undefined);
    if (!current() || !result) return;
    progress(undefined);
    if (result.state === 'retired') return retire();
    if (result.state !== 'ready') {
      report(result);
      setReview(undefined);
      refresh((n) => n + 1);
      return;
    }
    if (!confirming) return order(result.sections);
    const { sections } = result;
    const body = {
      ...sections[0]!.body,
      doc: { type: 'doc', content: sections.flatMap(({ body }) => body.doc.content ?? []) },
    };
    const issue = append(body, sections.at(-1)!.selection.memoId);
    if (issue) return report(issue);
    const last = body.doc.content.at(-1)?.attrs?.id;
    if (typeof last === 'string') setAddedId(last);
    applied.current = true;
    close();
  }

  function reviewSelection() {
    if (busy) return;
    if (typeof problem === 'object' && problem.state === 'changed') {
      const rows = chosen.length ? [...chosen] : [problem.latest];
      rows[problem.index] = problem.latest;
      change(rows);
      void read(rows);
    } else if (chosen.length) void read(chosen, !!review);
    else if (initial) void read([initial]);
  }

  const error = typeof problem === 'object' ? problem : undefined;
  const index = (error?.index ?? 0) + 1;
  const message =
    error?.state === 'missing'
      ? chosen.length
        ? m.notes_export_missing({ index })
        : m.notes_workspace_develop_stale()
      : error?.state === 'changed'
        ? m.notes_export_changed({ index })
        : error?.state === 'retry'
          ? m.notes_export_retry({ index })
          : error?.state === 'unsupported'
            ? (chosen.length ? index + ' · ' : '') + copy.unsupported
            : problem === 'shared'
              ? m.knowledge_folder_shared()
              : problem === 'location'
                ? m.knowledge_private_structure_changed()
                : problem === 'failed'
                  ? m.knowledge_navigation_unavailable()
                  : problem === 'draft'
                    ? m.knowledge_memo_append_changed()
                    : problem
                      ? copy.large
                      : undefined;
  const removeFirst =
    error?.state === 'missing' || error?.state === 'unsupported' || problem === 'large' || error?.state === 'large';
  const retryOrigin = initial && !chosen.length && (error?.state === 'retry' || error?.state === 'changed');
  return (
    <>
      <Button
        type="button"
        ref={opener}
        variant={initial ? 'default' : 'outline'}
        className={knowledgeControl}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => {
          if (!reader.current()) return;
          applied.current = false;
          setOpen(true);
          if (initial) void read([initial]);
        }}
      >
        {added ? <Check aria-hidden /> : <NotebookPen aria-hidden />}
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={review ? m.notes_week_preview() : copy.add}
        description={review ? copy.preview : copy.select}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-2xl"
        finalFocus={() => (applied.current ? editor() : (opener.current ?? false))}
      >
        {open && (
          <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
            <div className={weekToolbar} ref={top}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {review && !busy ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className={knowledgeControl}
                    onClick={() => {
                      change(chosen);
                      action.current?.focus();
                    }}
                  >
                    {m.notes_week_edit()}
                  </Button>
                ) : (
                  <span role="status" className="text-muted-foreground">
                    {busy
                      ? m.notes_export_checking({ n: checking + 1, count: chosen.length || 1 })
                      : m.notes_export_count({ count: chosen.length, limit: firstPageLimit })}
                  </span>
                )}
                <Button
                  type="button"
                  ref={action}
                  className={knowledgeControl}
                  focusableWhenDisabled
                  disabled={disabled || busy || removeFirst || (!chosen.length && !retryOrigin)}
                  onClick={reviewSelection}
                >
                  {review
                    ? m.knowledge_memo_append_confirm()
                    : error?.state === 'changed'
                      ? m.notes_week_latest()
                      : error?.state === 'retry'
                        ? m.knowledge_retry()
                        : m.notes_week_preview()}
                </Button>
              </div>
              {message && (
                <p className="mt-2" role="alert">
                  {message}
                </p>
              )}
            </div>
            {review ? (
              <ol className="divide-y divide-border">
                {review.map(({ selection, body }, i) => (
                  <li key={selection.memoId} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="text-xs text-muted-foreground">
                        {i + 1} · <MemoCaptureTimes memo={selection} locale={locale} />
                        <p>{m.notes_export_saved({ date: memoDate(selection.savedAt, locale) })}</p>
                      </div>
                      <div className="flex">
                        {review.length > 1 &&
                          ([-1, 1] as const).map((step) => (
                            <Button
                              key={step}
                              type="button"
                              className="ui-touch-target"
                              size="icon"
                              variant="ghost"
                              aria-label={
                                (step < 0 ? m.editor_preferences_move_up() : m.editor_preferences_move_down()) +
                                ' · ' +
                                (i + 1)
                              }
                              focusableWhenDisabled
                              disabled={busy || !review[i + step]}
                              onClick={() => {
                                const next = [...review];
                                next.splice(i + step, 0, ...next.splice(i, 1));
                                order(next);
                              }}
                            >
                              {step < 0 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                            </Button>
                          ))}
                        <Button
                          type="button"
                          className="ui-touch-target"
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label={m.notes_export_remove({ index: i + 1 })}
                          onClick={() => {
                            order(review.filter((item) => item.selection !== selection));
                            action.current?.focus();
                          }}
                        >
                          <X aria-hidden />
                        </Button>
                      </div>
                    </div>
                    <DocumentBody document={body} locale={locale} />
                  </li>
                ))}
              </ol>
            ) : (
              !busy && (
                <>
                  {!!chosen.length && (
                    <details className="border-b border-border" open={!!error}>
                      <NativeDisclosureSummary className={knowledgeSummary}>
                        {m.notes_export_selection()}
                      </NativeDisclosureSummary>
                      <ChosenMemos
                        chosen={chosen}
                        locale={locale}
                        remove={(id) => change(chosen.filter((row) => row.memoId !== id))}
                      />
                    </details>
                  )}
                  <MemoRows
                    locale={locale}
                    operations={reader}
                    list={{ kind: 'active' }}
                    revision={reload}
                    {...(position && { initial: position })}
                    remember={remember}
                    selected={selected}
                    picker={{
                      controls: () => null,
                      disabled: (id) => chosen.length >= firstPageLimit && !selected.has(id),
                    }}
                    select={(row) => {
                      if (!('memoId' in row)) return;
                      if (selected.has(row.memoId)) change(chosen.filter((item) => item.memoId !== row.memoId));
                      else if (chosen.length < firstPageLimit) change([...chosen, row]);
                    }}
                  />
                </>
              )
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
