import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookOpenIcon,
  DownloadIcon,
  FilePlus2Icon,
  FileTextIcon,
  NotebookPenIcon,
  XIcon,
} from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useReadingMemo } from '../../knowledge/report-memo';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { downloadReviewedText, type TransferNotice } from '../../shell/reviewed-text';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { observationLimit } from '../continue/comparison-notes';
import { ComparisonReference } from '../continue/comparison-reference';
import type { Comparison } from '../continue/passage-directory-return';
import { ReportRecovery } from './report-recovery';
import {
  reportLimit,
  reviewReport,
  type Place,
  type ReportEntry,
  type ReportDraft,
  type ReportPreview,
  type ReportRead,
} from './report';

type Props = {
  reader: string | null;
  locale: Locale;
  resume: ReportDraft | undefined;
  back: boolean;
  visitMemo: (draft: ReportDraft, open: () => Promise<void>) => void;
  disabled: boolean;
  revoked: boolean;
  request: ReportRead;
  denied: () => void;
  change: (pair: Comparison) => void;
};

export function useReadingReport({
  reader,
  back,
  visitMemo,
  locale,
  resume,
  disabled,
  revoked,
  request,
  denied,
  change,
}: Props) {
  const [rows, setRows] = useState<ReportEntry[]>(resume?.rows ?? []);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<ReportPreview>();
  const [manual, setManual] = useState(false);
  const output = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState<TransferNotice>('');
  const suggestCopy = typeof notice !== 'string';
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const focus = useRef<string | undefined>(undefined);
  const title = m.library_report_title();
  const [name, setName] = useState(resume?.name);
  const suggested = preview?.firstTitle ? title + ' · ' + preview.firstTitle : title;
  const memoTitle = name ?? (suggested.length <= 160 ? suggested : title);
  const memo = useReadingMemo(reader, memoTitle, preview?.notes, resume?.saved);
  const draft: ReportDraft = { rows, name, saved: memo?.acknowledged };
  const returned = useRef(false);
  useLayoutEffect(() => {
    if (back && !returned.current && !revoked && rows.length) {
      returned.current = true;
      setOpen(true);
    }
  }, [back, revoked, rows.length]);
  const linked = preview?.notes.every((section) => section.links.every((link) => link.href));
  const active = rows.filter((row) => !row.removed);
  const removed = rows.filter((row) => row.removed);
  const peers = rows.flatMap((row) => row.places.map(({ target }) => target));

  // Leave room for the sticky actions as the comment grows or a phone keyboard opens.
  function revealComment() {
    body.current?.querySelector<HTMLTextAreaElement>('textarea:focus')?.scrollIntoView({ block: 'nearest' });
  }

  useLayoutEffect(() => {
    if (!open || preview || !body.current) return;
    const resize = new ResizeObserver(revealComment);
    resize.observe(body.current);
    window.visualViewport?.addEventListener('resize', revealComment);
    return () => {
      resize.disconnect();
      window.visualViewport?.removeEventListener('resize', revealComment);
    };
  }, [open, preview]);

  useLayoutEffect(() => () => operation.current?.abort(), []);
  useLayoutEffect(() => {
    if (revoked) reset();
  }, [revoked]);
  useLayoutEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      if (manual && output.current) {
        const field = output.current;
        field.focus({ preventScroll: true });
        field.select();
        field.scrollTop = 0;
        field.scrollIntoView({ block: 'nearest' });
        return;
      }
      const target = focus.current
        ? body.current?.querySelector<HTMLElement>('[data-entry="' + focus.current + '"]')
        : body.current;
      target?.focus({ preventScroll: true });
      if (target === body.current) target?.closest('[data-slot="bottom-sheet-body"], [role="dialog"]')?.scrollTo(0, 0);
      else target?.scrollIntoView({ block: 'center' });
      focus.current = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, preview, rows.length, active.length, manual]);

  function close() {
    focus.current = undefined;
    operation.current?.abort();
    operation.current = null;
    setOpen(false);
    setManual(false);
    setBusy(false);
    setPreview(undefined);
    setNotice('');
  }

  function reset() {
    close();
    setRows([]);
    setName(undefined);
    memo?.clear();
  }

  function update(next: ReportEntry[]) {
    setNotice('');
    setRows(next);
  }

  function move(row: ReportEntry, delta: number) {
    const neighbor = active[active.indexOf(row) + delta];
    if (neighbor) update(rows.map((item) => (item === row ? neighbor : item === neighbor ? row : item)));
  }

  function remove(row: ReportEntry) {
    if (!row.removed && row.comment) {
      if (removed.length >= reportLimit) return setNotice(m.library_report_recovery_full());
      focus.current = row.key;
      return update(rows.map((item) => (item === row ? { ...item, removed: true } : item)));
    }
    const index = rows.indexOf(row);
    const next = rows.filter((item) => item !== row);
    if (!next.length) return reset();
    focus.current = (next[index] ?? next[index - 1])?.key;
    update(next);
  }

  async function review(action: 'preview' | 'download' | 'select' | 'memo') {
    if (operation.current || !active.length) return;
    const controller = new AbortController();
    operation.current = controller;
    setNotice('');
    setManual(false);
    setBusy(true);
    try {
      const next = await reviewReport(rows, locale, request, controller.signal);
      if (controller.signal.aborted) return;
      if (next === 'denied') return denied();
      if (next === 'interrupted') {
        setPreview(undefined);
        return setNotice(m.library_passage_error());
      }
      setRows(next.entries);
      if (!preview || next.preview.text !== preview.text) {
        if (preview) setNotice(m.library_report_recheck());
        setPreview(next.preview);
        return;
      }
      if (action === 'select') return setManual(true);
      if (action === 'memo' && memo && linked) {
        const message = await memo.save(controller.signal);
        if (!controller.signal.aborted) setNotice(message);
        return;
      }
      if (action !== 'download') return;
      setNotice(downloadReviewedText(preview.text, 'rezics-reading-report.txt', locale, m.library_report_select()));
    } catch {
      if (!controller.signal.aborted) {
        setPreview(undefined);
        setNotice(m.library_passage_error());
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  const full = active.length >= reportLimit ? m.library_report_limit({ count: reportLimit }) : undefined;
  function append(trigger: HTMLElement | null, places: Place[], comment: string, label?: string) {
    if (disabled || revoked) return;
    opener.current = trigger;
    if (full) setNotice(full);
    else {
      const key = crypto.randomUUID();
      focus.current = key;
      update([...rows, { key, places, comment, include: false, ...(label && { label }) }]);
    }
    setOpen(true);
  }

  const add = (places: Place[], comment = '', label?: string) => (
    <Button
      className="ui-control-sm"
      variant="outline"
      size="sm"
      aria-haspopup="dialog"
      disabled={disabled}
      onClick={(event) => append(event.currentTarget, places, comment, label)}
    >
      <FilePlus2Icon aria-hidden />
      {places.length === 2 ? m.library_report_pair() : m.library_report_add()}
    </Button>
  );

  const control = rows.length > 0 && (
    <Button
      className="ui-control-sm"
      size="sm"
      variant="outline"
      disabled={disabled}
      aria-haspopup="dialog"
      onClick={(event) => {
        opener.current = event.currentTarget;
        setOpen(true);
      }}
    >
      <FileTextIcon aria-hidden />
      {title} · {active.length}
      {!!removed.length && ' · ' + m.library_report_removed() + ' ' + removed.length}
    </Button>
  );

  const dialog = (
    <ResponsiveDialog
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
      title={title + ' · ' + active.length + ' / ' + reportLimit}
      description={manual ? m.library_report_manual() : preview ? m.library_report_intake() : m.library_report_scope()}
      closeLabel={m.library_destination_close()}
      finalFocus={() =>
        !opener.current?.isConnected
          ? (document.querySelector<HTMLButtonElement>('#account-bookmarks h2 button') ?? false)
          : (opener.current ?? false)
      }
      className="sm:max-w-2xl"
    >
      {open && (
        <div ref={body} tabIndex={-1} className="min-w-0 space-y-3 text-sm wrap-anywhere outline-none">
          {preview ? (
            <div className="space-y-2">
              {memo &&
                !manual &&
                (linked ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-0 flex-1 basis-52 text-xs font-medium">
                      {m.library_report_memo_title()}
                      <span role="status" className="ms-2 text-muted-foreground">
                        {memo.saved && m.knowledge_private_readback_confirmed()}
                      </span>
                      <Input
                        className="mt-1"
                        dir="auto"
                        maxLength={160}
                        value={memoTitle}
                        autoComplete="off"
                        disabled={busy || memo.retry}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </label>
                    {memo.saved ? (
                      memo.open && (
                        <Button
                          className="ui-control max-sm:w-full"
                          disabled={busy}
                          onClick={() => memo.open && visitMemo(draft, memo.open)}
                        >
                          <NotebookPenIcon aria-hidden />
                          {m.library_report_memo_open()}
                        </Button>
                      )
                    ) : (
                      <Button
                        className="ui-control max-sm:w-full"
                        disabled={busy || !memoTitle.trim()}
                        onClick={() => void review('memo')}
                      >
                        <NotebookPenIcon aria-hidden />
                        {memo.retry
                          ? m.knowledge_private_retry_save()
                          : memo.another
                            ? m.library_report_memo_copy()
                            : m.library_report_memo_save()}
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground">{m.library_report_memo_unavailable()}</p>
                ))}
              {manual ? (
                <Textarea
                  ref={output}
                  readOnly
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={title}
                  dir="auto"
                  className="h-[38dvh] select-text field-sizing-fixed"
                  value={preview.text}
                />
              ) : (
                <>
                  <ol className="divide-y rounded-lg bg-muted/50 px-3 leading-relaxed">
                    {preview.notes.map(({ links, comment }, i) => (
                      <li key={i} className="py-3">
                        {links.map(({ label }, j) => (
                          <p key={j} dir="auto" className="font-medium">
                            {label}
                          </p>
                        ))}
                        {comment && (
                          <p dir="auto" className="mt-1.5 border-s-2 border-foreground/30 ps-3 whitespace-pre-wrap">
                            {comment}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                  <details>
                    <LibraryDisclosureSummary>
                      {m.sources_references()} · {active.reduce((sum, row) => sum + row.places.length, 0)}
                    </LibraryDisclosureSummary>
                    <div className="py-2 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
                      {preview.references}
                    </div>
                  </details>
                </>
              )}
            </div>
          ) : (
            <ol className="divide-y">
              {rows.map((row) => {
                const index = active.indexOf(row);
                const ordinal = (row.removed ? removed.indexOf(row) : index) + 1;
                const replace = (patch: Partial<ReportEntry>) =>
                  update(rows.map((item) => (item === row ? { ...item, ...patch } : item)));
                const command = (delta: number, label: string, icon: React.ReactNode) => (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ui-touch-target aria-disabled:opacity-35"
                    title={label}
                    aria-label={label + ' · ' + ordinal}
                    focusableWhenDisabled
                    disabled={busy || index + delta < 0 || index + delta >= active.length}
                    onClick={() => (delta ? move(row, delta) : remove(row))}
                  >
                    {icon}
                  </Button>
                );
                return (
                  <li
                    key={row.key}
                    tabIndex={-1}
                    data-entry={row.key}
                    className="scroll-mt-2 scroll-mb-20 space-y-1 py-3 outline-none first:pt-0"
                  >
                    <div className="flex items-center gap-1">
                      <span className="me-auto font-semibold">
                        {row.removed && m.library_report_removed() + ' '}
                        {ordinal}.{' '}
                        <bdi>
                          {row.label ??
                            (row.places.length === 1 ? m.library_pair_position() : m.library_passage_parallel_title())}
                        </bdi>
                      </span>
                      {!row.removed && (
                        <>
                          {command(-1, m.library_member_move_up(), <ArrowUpIcon aria-hidden />)}
                          {command(1, m.library_member_move_down(), <ArrowDownIcon aria-hidden />)}
                          {command(0, m.library_remove(), <XIcon aria-hidden />)}
                        </>
                      )}
                    </div>
                    {row.places.map(({ target }, i) => (
                      <div key={i} className="flex items-baseline gap-2">
                        {row.places.length === 2 && <span>{i === 0 ? 'A' : 'B'}</span>}
                        <ComparisonReference target={target} peers={peers} />
                      </div>
                    ))}
                    {row.removed ? (
                      <ReportRecovery
                        comment={row.comment}
                        ordinal={ordinal}
                        busy={busy}
                        full={active.length >= reportLimit}
                        restore={() => {
                          focus.current = row.key;
                          replace({ removed: false });
                        }}
                        discard={() => remove(row)}
                      />
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-x-2">
                          <label className="flex min-h-11 cursor-pointer items-center gap-2">
                            <Checkbox
                              disabled={busy}
                              checked={row.include}
                              onCheckedChange={(include) => replace({ include })}
                            />
                            {m.library_report_include()}
                            <span className="sr-only"> · {ordinal}</span>
                          </label>
                          <Button
                            className="ui-control-sm"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              const [a, b] = row.places;
                              opener.current = null;
                              close();
                              change(b ? [{ ...a!.target }, { ...b.target }] : [{ ...a!.target }]);
                            }}
                          >
                            <BookOpenIcon aria-hidden />
                            {m.library_report_revisit()}
                          </Button>
                        </div>
                        {row.include ? (
                          <Textarea
                            dir="auto"
                            autoComplete="off"
                            className="max-h-[30dvh] scroll-mb-24"
                            onFocus={revealComment}
                            maxLength={observationLimit}
                            disabled={busy}
                            aria-label={m.library_comparison_personal() + ' · ' + ordinal}
                            value={row.comment}
                            onChange={(event) => replace({ comment: event.target.value })}
                          />
                        ) : (
                          row.comment && (
                            <p dir="auto" className="whitespace-pre-wrap text-muted-foreground">
                              {row.comment}
                            </p>
                          )
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="sticky -bottom-4 space-y-2 border-t bg-popover pt-2 pb-4 sm:-bottom-6 sm:pb-6">
            <p role="status" className="empty:hidden">
              {busy
                ? m.library_passage_loading()
                : suggestCopy
                  ? notice.manual
                  : notice || (memo?.retry && preview ? m.knowledge_private_uncertain() : '')}
            </p>
            {preview && <p className="text-xs text-muted-foreground">{m.library_export_privacy()}</p>}
            <div className="flex flex-wrap justify-between gap-1 max-sm:[&>button]:px-2 sm:gap-2">
              <Button
                className="ui-control"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (!preview) return close();
                  setManual(false);
                  setPreview(undefined);
                  setNotice('');
                }}
              >
                {preview ? m.library_collection_edit() : m.library_report_more()}
              </Button>
              {preview && (
                <Button
                  variant={suggestCopy ? 'default' : 'outline'}
                  className="ui-control ms-auto"
                  disabled={busy}
                  onClick={() => void review('select')}
                >
                  {m.library_report_select()}
                </Button>
              )}
              <Button
                className="ui-control"
                disabled={busy || !active.length}
                variant={suggestCopy || (preview && memo && linked && !manual) ? 'outline' : 'default'}
                onClick={() => void review(preview ? 'download' : 'preview')}
              >
                {preview ? (
                  <>
                    <DownloadIcon aria-hidden className="max-sm:hidden" />
                    {m.library_report_download()}
                  </>
                ) : (
                  m.library_report_preview()
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
  return { draft, add, append, full, control, dialog };
}
