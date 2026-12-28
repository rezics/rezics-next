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

type Review = { text: string; stamps: (string | undefined)[] } | { error: string };

export function DecisionRecord({ saved, dirty, checks, labels, store }: Props) {
  const { current } = store;
  const trigger = useRef<HTMLButtonElement>(null);
  const visit = useRef(0);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review>();
  useSheetReview(store, open);
  const busy = checks.some((check) => check.isFetching);
  function stale() {
    visit.current++;
    setReview({ error: m.benchmark_sheet_stale() });
  }
  useEffect(() => {
    if (!open) return;
    function changed() {
      if (!current()) stale();
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [open, current]);

  async function prepare() {
    const request = ++visit.current;
    setReview(undefined);
    setOpen(true);
    if (!current()) return stale();
    try {
      const results = await Promise.all(checks.map((check) => check.refetch()));
      if (request !== visit.current || !trigger.current) return;
      if (!current()) return stale();
      // A failed refetch may retain old data. It cannot stand in for the missing scope.
      const evidence = results.map((result) => (result.isSuccess ? result.data : undefined));
      const text = decisionText(saved, evidence, labels, browserPublicOrigin(), new Date());
      setReview(text ? { text, stamps: evidence.map((item) => item?.stamp) } : { error: m.benchmark_sheet_missing() });
    } catch {
      if (request === visit.current) setReview({ error: m.subject_compare_export_unavailable() });
    }
  }

  const ready = review && 'text' in review;
  const superseded =
    ready && checks.some((check, i) => (check.isSuccess ? check.data.stamp : undefined) !== review.stamps[i]);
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
          (!review || busy ? (
            <p role="status">{m.candidate_loading()}</p>
          ) : !ready || superseded ? (
            <p role="alert">{'error' in review ? review.error : m.benchmark_record_recheck()}</p>
          ) : (
            <Preview record={review.text} note={saved.note} current={current} stale={stale} />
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
  store: DecisionStore;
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
