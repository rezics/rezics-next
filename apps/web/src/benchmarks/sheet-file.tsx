import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { sheetPrivacy } from './decision-privacy';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { downloadLocalBlob } from '../shell/local-download';
import { useSubjectLabels } from '../subject/public-labels';
import { pairKey, readSheetFile, sheetFile, sheetLimit, type Sheet } from './decision-data';
import { type DecisionStore, useSheetReview } from './decision-store';
import { direction, mismatchNames } from './report-facts';
import { checkRequirement, requirementFacts, type Evidence } from './requirement';
import { help, row } from './shared';

type Props = { accountId: string | null; store: DecisionStore };
type Review = { sheet: Sheet; incoming: boolean; scopes: (Evidence | undefined)[] };

function position(report: Evidence['reports'][number], id: string) {
  return report.results.findIndex((result) => result.releaseId === id) + 1;
}

function signature({ sheet, scopes }: Review) {
  // The stored fingerprint intentionally ignores the positions of unrelated results.
  return JSON.stringify(
    scopes.map(
      (scope) => scope && [scope.stamp, ...scope.reports.map((report) => sheet.pair.map((id) => position(report, id)))],
    ),
  );
}

function blockImport(store: DecisionStore, sheet: Sheet) {
  if (store.sheets.some((s) => pairKey(s.pair) === pairKey(sheet.pair))) return m.benchmark_file_duplicate();
  if (store.sheets.length >= sheetLimit) return m.benchmark_sheets_full();
}

export function SheetFile({ accountId, store, dirty }: Props & { dirty?: boolean }) {
  const [open, setOpen] = useState(false);
  useSheetReview(store, open);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        className="ui-control"
        variant="outline"
        disabled={dirty}
        onClick={() => setOpen(true)}
      >
        {m.benchmark_file_title()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.benchmark_file_title()}
        description={m.benchmark_file_help()}
        closeLabel={m.report_copy_recovery_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && <Transfer accountId={accountId} store={store} />}
      </ResponsiveDialog>
    </>
  );
}

function Transfer({ accountId, store }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [include, setInclude] = useState(false);
  const [omit, setOmit] = useState(false);
  const noteId = useId();
  const omitId = useId();
  const heading = useRef<HTMLParagraphElement>(null);
  function stale() {
    request.current?.abort();
    setBusy(false);
    setReview(undefined);
    setMessage('');
    setError(m.benchmark_sheet_stale());
  }
  useLayoutEffect(() => {
    function changed() {
      if (!store.current()) stale();
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [store]);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (review || error || message) heading.current?.focus();
  }, [review, error, message]);

  async function check(source: File | Sheet, previous?: Review) {
    if (request.current) return;
    if (!store.current()) return stale();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setError('');
    setMessage('');
    setBusy(true);
    setReview(undefined);
    setInclude(false);
    setOmit(false);
    try {
      const incoming = previous?.incoming ?? source instanceof File;
      const sheet = source instanceof File ? await readSheetFile(source) : source;
      if (signal.aborted) return;
      if (!store.current()) return stale();
      const denied = incoming && blockImport(store, sheet);
      if (denied) return setError(denied);
      const { pair, rows } = sheet;
      const scopes = await Promise.all(
        rows.map(async (item) => {
          const evidence = await checkRequirement(accountId, item, pair, signal).catch(() => undefined);
          return evidence?.reports.some((report) => pair.some((id) => position(report, id))) ? evidence : undefined;
        }),
      );
      if (signal.aborted) return;
      if (!store.current()) return stale();
      if (!pair.every((id) => scopes.some((scope) => scope?.reports.some((report) => position(report, id)))))
        return setError(m.benchmark_file_missing());
      const next = { sheet, incoming, scopes };
      if (!previous) return setReview(next);
      if (signature(previous) !== signature(next)) return setError(m.benchmark_record_recheck());
      if (!omit && scopes.includes(undefined)) return setError(m.benchmark_sheet_missing());
      const accepted = { pair, rows: rows.filter((_, i) => scopes[i]), note: include ? sheet.note : '' };
      if (incoming) {
        if (!(await store.save(accepted, signal))) setError(m.benchmark_sheet_storage());
      } else {
        downloadLocalBlob(sheetFile(accepted), 'rezics-decision-sheet.json');
        setMessage(m.thread_portable_download_started());
      }
    } catch {
      if (!signal.aborted) setError(previous ? m.conversation_import_download_failed() : m.benchmark_file_invalid());
    } finally {
      request.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const missing = review?.scopes.includes(undefined);
  const full = store.sheets.length >= sheetLimit;
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere sm:gap-3">
      {busy ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : review ? (
        <>
          <Observations {...review} heading={heading} />
          {missing && (
            <Field orientation="horizontal">
              <Checkbox id={omitId} checked={omit} onCheckedChange={setOmit} />
              <FieldLabel htmlFor={omitId}>{m.benchmark_file_omit()}</FieldLabel>
            </Field>
          )}
          {!!review.sheet.note.trim() && (
            <>
              <Field orientation="horizontal">
                <Checkbox id={noteId} checked={include} onCheckedChange={setInclude} />
                <FieldLabel htmlFor={noteId}>
                  {review.incoming ? m.benchmark_file_note() : m.benchmark_record_include()}
                </FieldLabel>
              </Field>
              {include && (
                <blockquote className="border-s-2 ps-3 whitespace-pre-wrap [unicode-bidi:plaintext]">
                  <bdi>{review.sheet.note}</bdi>
                </blockquote>
              )}
            </>
          )}
          {review.incoming && store.enabled && <p className={help}>{sheetPrivacy(true)}</p>}
          <div className={row}>
            <Button
              type="button"
              className="ui-control"
              disabled={missing && !omit}
              onClick={() => void check(review.sheet, review)}
            >
              {review.incoming
                ? store.enabled
                  ? m.benchmark_sheet_save()
                  : m.benchmark_file_add()
                : m.benchmark_file_download()}
            </Button>
          </div>
        </>
      ) : (
        <>
          {(message || error) && (
            <p role={error ? 'alert' : 'status'} tabIndex={-1} ref={heading}>
              {message || error}
            </p>
          )}
          <div className={row}>
            {store.sheet && (
              <Button type="button" className="ui-control" onClick={() => void check(store.sheet!)}>
                {m.benchmark_file_review()}
              </Button>
            )}
            <input
              hidden
              type="file"
              ref={file}
              accept=".json,application/json"
              onChange={(e) => {
                const chosen = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (chosen) void check(chosen);
              }}
            />
            <Button
              type="button"
              className="ui-control"
              variant={store.sheet ? 'outline' : 'default'}
              disabled={full}
              onClick={() => file.current?.click()}
            >
              {m.software_pair_pick_file()}
            </Button>
          </div>
          {full && <p className={help}>{m.benchmark_sheets_full()}</p>}
        </>
      )}
    </div>
  );
}

const number = (n: number) => n.toLocaleString(getLocale(), { maximumSignificantDigits: 17 });

function Observations({ sheet: { pair, rows }, scopes, heading }: Review & { heading: Ref<HTMLParagraphElement> }) {
  const reports = scopes.flatMap((scope) => scope?.reports ?? []);
  const ids = [...new Set([...pair, ...reports.map((r) => r.subjectId)])];
  const labels = useSubjectLabels(ids);
  const peers = reports.map((r) => r.id);
  return (
    <>
      <div className="grid min-w-0 grid-cols-2 items-start gap-3">
        {pair.map((id, i) => (
          <div key={id} className="flex min-w-0 flex-wrap items-center gap-x-2">
            <strong>
              {i ? 'B' : 'A'} · <bdi>{labels.get(id) ?? m.subject_value_unlabelled()}</bdi>
            </strong>
            <ResourceIdentifier value={id} peers={pair} label={m.conversation_release()} />
          </div>
        ))}
      </div>
      <p ref={heading} tabIndex={-1} className={help}>
        <strong className="text-foreground">
          {m.benchmark_sheet_rows()} · {scopes.filter(Boolean).length}/{rows.length}
        </strong>{' '}
        {m.benchmark_file_order()}
      </p>
      <ol
        className="grid min-w-0 max-h-[29dvh] divide-y overflow-auto sm:max-h-[40dvh] border-y text-sm"
        tabIndex={0}
        aria-label={m.benchmark_sheet_rows()}
      >
        {rows.map((item, index) => {
          const scope = scopes[index];
          const name = m.benchmark_sheet_row({ n: String(index + 1) });
          if (!scope)
            return (
              <li key={item.id} className="py-3">
                {name} · {m.benchmark_sheet_missing()}
              </li>
            );
          const facts = requirementFacts(scope, item, pair);
          return (
            <li key={item.id} className="grid min-w-0 gap-1.5 py-3">
              <div className={row + ' justify-between'}>
                <strong>{name}</strong>
                <span>
                  {facts.target !== null
                    ? m.benchmark_sheet_target() +
                      ' ' +
                      facts.operator +
                      ' ' +
                      number(facts.target) +
                      ' ' +
                      facts.first.unit
                    : !facts.eligible
                      ? [item.target === null ? '' : number(item.target), m.benchmark_record_withheld()]
                          .filter(Boolean)
                          .join(' · ')
                      : m.benchmark_record_no_target()}
                </span>
              </div>
              {facts.changed && <p>{m.benchmark_sheet_changed()}</p>}
              {!!facts.mismatches.length && (
                <p>
                  {m.benchmark_report_mismatch()} · {mismatchNames(facts.mismatches)}
                </p>
              )}
              {facts.shared && (
                <p>
                  {m.benchmark_same_source()}{' '}
                  {facts.conflict ? m.benchmark_conflicting() : facts.unresolved && m.benchmark_report_unresolved()}
                </p>
              )}
              {facts.complete && facts.comparable && facts.split && <p>{m.benchmark_release_split()}</p>}
              {facts.reversed && <p>{m.benchmark_release_reversed()}</p>}
              {facts.rows.map(({ report, a, b }) => (
                <div key={report.id} className="grid min-w-0 gap-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <bdi>{labels.get(report.subjectId) ?? m.benchmark_subject()}</bdi> · <bdi>{report.method}</bdi> ·{' '}
                    <bdi>{report.publisher}</bdi>
                    <ResourceIdentifier value={report.id} peers={peers} label={m.benchmark_report()} />
                  </div>
                  <p className={help}>
                    <bdi>{report.metric}</bdi> · {direction(report)} ·{' '}
                    <bdi>{report.conditions ?? m.benchmark_unspecified()}</bdi>
                  </p>
                  <div className="grid grid-cols-2 gap-3 font-medium tabular-nums">
                    {[a, b].map((result, i) => (
                      <span key={pair[i]}>
                        {i ? 'B' : 'A'} ·{' '}
                        {result ? (
                          <>
                            {number(result.score)} <bdi>{report.unit}</bdi>{' '}
                            <span className={help}>#{position(report, result.releaseId)}</span>
                          </>
                        ) : (
                          m.benchmark_not_reported()
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </li>
          );
        })}
      </ol>
    </>
  );
}
