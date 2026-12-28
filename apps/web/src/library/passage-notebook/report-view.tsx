import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookOpenIcon,
  DownloadIcon,
  FilePlus2Icon,
  FileTextIcon,
  XIcon,
} from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { downloadReviewedText, type TransferNotice } from '../../shell/reviewed-text';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { observationLimit } from '../continue/comparison-notes';
import { ComparisonReference } from '../continue/comparison-reference';
import type { Comparison } from '../continue/passage-directory-return';
import { reportLimit, reviewReport, type Place, type ReportEntry, type ReportPreview, type ReportRead } from './report';

type Props = {
  locale: Locale;
  resume: ReportEntry[] | undefined;
  disabled: boolean;
  revoked: boolean;
  request: ReportRead;
  denied: () => void;
  change: (pair: Comparison) => void;
};

export function useReadingReport({ locale, resume, disabled, revoked, request, denied, change }: Props) {
  const [rows, setRows] = useState<ReportEntry[]>(resume ?? []);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<ReportPreview>();
  const [manual, setManual] = useState(false);
  const output = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState<TransferNotice>('');
  const suggestCopy = typeof notice !== 'string';
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const focus = useRef<string | undefined>(undefined);
  const title = m.library_report_title();
  const peers = rows.flatMap((row) => row.places.map(({ target }) => target));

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
  }, [open, preview, rows.length, manual]);

  function close() {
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
  }

  function update(next: ReportEntry[]) {
    setNotice('');
    setRows(next);
  }

  function move(index: number, delta: number) {
    const next = rows.slice();
    const [row] = next.splice(index, 1);
    if (delta) next.splice(index + delta, 0, row!);
    else focus.current = (next[index] ?? next[index - 1])?.key;
    if (!next.length) return reset();
    update(next);
  }

  async function review(action: 'preview' | 'download' | 'select') {
    if (operation.current || !rows.length) return;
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

  const add = (places: Place[], comment = '', label?: string) => (
    <Button
      className="ui-control-sm"
      variant="outline"
      size="sm"
      aria-haspopup="dialog"
      disabled={disabled}
      onClick={(event) => {
        opener.current = event.currentTarget;
        if (rows.length < reportLimit) {
          const key = crypto.randomUUID();
          focus.current = key;
          update([...rows, { key, places, comment, include: false, ...(label && { label }) }]);
        } else setNotice(m.library_report_limit({ count: reportLimit }));
        setOpen(true);
      }}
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
      {title} · {rows.length}
    </Button>
  );

  const dialog = (
    <ResponsiveDialog
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
      title={title + ' · ' + rows.length + ' / ' + reportLimit}
      description={manual ? m.library_report_manual() : preview ? m.library_report_intake() : m.library_report_scope()}
      closeLabel={m.library_destination_close()}
      finalFocus={() => opener.current ?? false}
      className="sm:max-w-2xl"
    >
      {open && (
        <div ref={body} tabIndex={-1} className="min-w-0 space-y-3 text-sm wrap-anywhere outline-none">
          {preview ? (
            <div className="space-y-2">
              <p className="font-medium">{m.library_export_privacy()}</p>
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
                  <div dir="auto" className="rounded-lg bg-muted/50 p-3 leading-relaxed whitespace-pre-wrap">
                    {preview.summary}
                  </div>
                  <details>
                    <LibraryDisclosureSummary>
                      {m.sources_references()} · {peers.length}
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
              {rows.map((row, index) => {
                const ordinal = index + 1;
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
                    disabled={busy || index + delta < 0 || index + delta >= rows.length}
                    onClick={() => move(index, delta)}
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
                        {ordinal}.{' '}
                        <bdi>
                          {row.label ??
                            (row.places.length === 1 ? m.library_pair_position() : m.library_passage_parallel_title())}
                        </bdi>
                      </span>
                      {command(-1, m.library_member_move_up(), <ArrowUpIcon aria-hidden />)}
                      {command(1, m.library_member_move_down(), <ArrowDownIcon aria-hidden />)}
                      {command(0, m.library_remove(), <XIcon aria-hidden />)}
                    </div>
                    {row.places.map(({ target }, i) => (
                      <div key={i} className="flex items-baseline gap-2">
                        {row.places.length === 2 && <span>{i === 0 ? 'A' : 'B'}</span>}
                        <ComparisonReference target={target} peers={peers} />
                      </div>
                    ))}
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
                  </li>
                );
              })}
            </ol>
          )}
          <div className="sticky -bottom-4 space-y-2 border-t bg-popover pt-2 pb-4 sm:-bottom-6 sm:pb-6">
            <p role="status" className="empty:hidden">
              {busy ? m.library_passage_loading() : suggestCopy ? notice.manual : notice}
            </p>
            <div className="flex flex-wrap justify-between gap-2">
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
                disabled={busy}
                variant={suggestCopy ? 'outline' : 'default'}
                onClick={() => void review(preview ? 'download' : 'preview')}
              >
                {preview ? (
                  <>
                    <DownloadIcon aria-hidden />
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
  return { rows, add, control, dialog };
}
