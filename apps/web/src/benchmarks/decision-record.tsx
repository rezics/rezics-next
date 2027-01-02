import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { UseQueryResult } from '@tanstack/react-query';
import { Copy, Download, FileText } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { browserPublicOrigin } from '../shell/origin';
import type { Labels } from '../subject/public-labels';
import { type DecisionStore, useSheetReview } from './decision-store';
import type { Sheet } from './decision-data';
import { decisionText } from './decision-text';
import type { Evidence } from './requirement';
import { help, row } from './shared';

type Props = {
  saved: Sheet;
  dirty: boolean;
  checks: UseQueryResult<Evidence>[];
  labels: Labels;
  store: DecisionStore;
};

type Review =
  | { text: string | undefined; stamps: (string | undefined)[]; observed: number[]; updated: boolean }
  | { error: string; stale?: boolean };

const observed = (check: UseQueryResult<Evidence>) => Math.max(check.dataUpdatedAt, check.errorUpdatedAt);

function snapshot(saved: Sheet, checks: UseQueryResult<Evidence>[], labels: Labels, updated: boolean): Review {
  try {
    // A failed refetch may retain old data. It cannot stand in for the missing scope.
    const evidence = checks.map((result) => (result.isSuccess ? result.data : undefined));
    const text = decisionText(saved, evidence, labels, browserPublicOrigin(), new Date());
    return { text, stamps: evidence.map((item) => item?.stamp), observed: checks.map(observed), updated };
  } catch {
    return { error: m.subject_compare_export_unavailable() };
  }
}

export function DecisionRecord({ saved, dirty, checks, labels, store }: Props) {
  const { current, refresh } = store;
  const trigger = useRef<HTMLButtonElement>(null);
  const visit = useRef(0);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review>();
  useSheetReview(store, open);
  const busy = checks.some((check) => check.isFetching);
  function stale() {
    visit.current++;
    setReview({ error: m.benchmark_record_stale(), stale: true });
  }
  useEffect(() => {
    if (!open) return;
    if (review && 'error' in review && review.stale) {
      // The review holds incoming sheets until it closes, including a same-tab sync without a storage event.
      refresh();
      return;
    }
    function changed() {
      if (!current()) stale();
    }
    changed();
    window.addEventListener('storage', changed);
    window.addEventListener('focus', changed);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('focus', changed);
    };
  }, [open, current, review, refresh]);

  async function prepare() {
    const request = ++visit.current;
    setReview(undefined);
    setOpen(true);
    if (!current()) return stale();
    try {
      const results = await Promise.all(checks.map((check) => check.refetch()));
      if (request !== visit.current || !trigger.current) return;
      if (!current()) return stale();
      setReview(snapshot(saved, results, labels, false));
    } catch {
      if (request === visit.current) setReview({ error: m.subject_compare_export_unavailable() });
    }
  }

  const superseded =
    review &&
    'stamps' in review &&
    checks.some((check, i) => (check.isSuccess ? check.data.stamp : undefined) !== review.stamps[i]);
  useEffect(() => {
    // An admitted report changed while the sheet stayed put. Reuse these checks and start a new note choice.
    if (!open || !superseded || busy || !current()) return;
    // A refetch promise can resolve before its observer renders. Never rebuild from a previous observation.
    if (checks.every((check, i) => observed(check) >= review.observed[i]!))
      setReview(snapshot(saved, checks, labels, true));
  }, [open, superseded, busy, current, saved, checks, labels, review]);
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        className="ui-control"
        variant="outline"
        disabled={dirty || (!open && busy)}
        onClick={() => void prepare()}
      >
        <FileText aria-hidden />
        {m.benchmark_record_review()}
      </Button>
      {dirty && <span className={help}>{m.benchmark_record_save()}</span>}
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            visit.current++;
            setReview(undefined);
          }
          setOpen(next);
        }}
        title={m.benchmark_record_title()}
        description={m.benchmark_record_help()}
        closeLabel={m.report_copy_recovery_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-3xl"
      >
        {open &&
          (!review || busy || superseded ? (
            <p role="status">{m.candidate_loading()}</p>
          ) : 'error' in review || !review.text ? (
            <div className={row}>
              <p role="alert">{'error' in review ? review.error : m.benchmark_sheet_missing()}</p>
              {!('error' in review && review.stale) && (
                <Button type="button" className="ui-control" variant="outline" onClick={() => void prepare()}>
                  {m.knowledge_retry()}
                </Button>
              )}
            </div>
          ) : (
            <>
              {review.updated && (
                <p role="status" className={help}>
                  {m.benchmark_record_recheck()}
                </p>
              )}
              <Preview record={review.text} note={saved.note} current={current} stale={stale} />
            </>
          ))}
      </ResponsiveDialog>
    </>
  );
}

function Preview({
  record,
  note,
  current,
  stale,
}: {
  record: string;
  note: string;
  current: DecisionStore['current'];
  stale: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [include, setInclude] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const text = include ? record + '\n\n' + m.benchmark_sheet_note() + '\n' + note : record;
  function recover(message: string) {
    setMessage(message);
    field.current?.focus();
    field.current?.select();
  }
  async function copy() {
    if (!current()) return stale();
    if (pending) return;
    setPending(true);
    setMessage('');
    try {
      await navigator.clipboard.writeText(text);
      setMessage(m.thread_portable_copied());
    } catch {
      recover(m.thread_portable_error_copy());
    } finally {
      setPending(false);
    }
  }
  function download() {
    if (!current()) return stale();
    try {
      downloadLocalBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'rezics-decision.txt');
      setMessage(m.thread_portable_download_started());
    } catch {
      recover(m.conversation_import_download_failed());
    }
  }
  return (
    <div className="grid min-w-0 gap-3">
      {note.trim() && (
        <Field orientation="horizontal">
          <Checkbox
            id={id}
            disabled={pending}
            checked={include}
            onCheckedChange={(value) => {
              setInclude(value);
              setMessage('');
              requestAnimationFrame(() => {
                if (field.current) field.current.scrollTop = value ? field.current.scrollHeight : 0;
              });
            }}
          />
          <FieldLabel htmlFor={id}>{m.benchmark_record_include()}</FieldLabel>
        </Field>
      )}
      <Textarea
        ref={field}
        readOnly
        aria-label={m.benchmark_record_title()}
        className="h-[46dvh] min-w-0 field-sizing-fixed overscroll-contain wrap-anywhere"
        spellCheck={false}
        value={text}
      />
      <div className={row}>
        <Button type="button" className="ui-control" aria-busy={pending} aria-disabled={pending} onClick={copy}>
          <Copy aria-hidden />
          {m.thread_draft_copy()}
        </Button>
        <Button type="button" variant="outline" className="ui-control" disabled={pending} onClick={download}>
          <Download aria-hidden />
          {m.cite_text()}
        </Button>
      </div>
      <p role="status" className={help + ' empty:hidden'}>
        {message}
      </p>
    </div>
  );
}
