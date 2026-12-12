import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import {
  isSourceUpdateInput,
  type SourceUpdateInput,
  type SourceUpdateReceipt,
  type SourceUpdatesReadResult,
  type SourceUpdateWriteResult,
} from './source-updates-contract';

export type SourceUpdateReportsPort = {
  read: () => Promise<SourceUpdatesReadResult>;
  write?: (input: SourceUpdateInput, key: string) => Promise<SourceUpdateWriteResult>;
};

type Attempt = { input: SourceUpdateInput; key: string };
type WriteState =
  | { kind: 'idle' | 'denied' | 'missing' | 'conflict' }
  | { kind: 'invalid'; field?: 'url' | 'date' }
  | { kind: 'recorded'; receipt: SourceUpdateReceipt }
  | { kind: 'sending'; attempt: Attempt; replay: boolean }
  | { kind: 'unavailable'; attempt: Attempt };

const control = 'h-auto min-h-11 max-w-full text-start whitespace-normal wrap-anywhere';
const focusTarget =
  'scroll-mt-28 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function SourceUpdateReports({ locale, read, write }: SourceUpdateReportsPort & { locale: string }) {
  const options = { locale: isLocale(locale) ? locale : getLocale() };
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const url = useRef<HTMLInputElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const proof = useRef<HTMLAnchorElement>(null);
  const viewProof = useRef<HTMLButtonElement>(null);
  const focus = useRef<'read' | 'complete' | 'retry' | 'url' | 'date' | null>(null);
  const [reading, setReading] = useState<SourceUpdatesReadResult | { kind: 'loading' }>({ kind: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [sourceModifiedOn, setSourceModifiedOn] = useState('');
  const [submission, setSubmission] = useState<WriteState>({ kind: 'idle' });
  const sending = useRef<Attempt | null>(null);

  // A port replacement starts a new reader visit. A list retry keeps the same visit.
  useLayoutEffect(() => {
    setReading({ kind: 'loading' });
    setSubmission({ kind: 'idle' });
    setEvidenceUrl('');
    setSourceModifiedOn('');
    return () => {
      sending.current = null;
      focus.current = null;
    };
  }, [locale, read, write]);

  useEffect(() => {
    let active = true;
    void read()
      .catch((): SourceUpdatesReadResult => ({ kind: 'unavailable' }))
      .then((result) => {
        if (active) setReading(result);
      });
    return () => {
      active = false;
    };
  }, [locale, read, write, refresh]);

  useLayoutEffect(() => {
    const target = focus.current;
    if (!target || (target === 'read' && reading.kind === 'loading')) return;
    focus.current = null;
    if (target === 'read' && title.current?.ownerDocument.activeElement !== title.current) return;
    if (target === 'url' || target === 'date') {
      (target === 'url' ? url : date).current?.focus();
    } else if (target === 'retry') {
      retry.current?.focus();
    } else {
      (viewProof.current ?? retry.current ?? summary.current ?? title.current)?.focus();
    }
  }, [reading, submission]);

  function retryRead() {
    if (retry.current?.ownerDocument.activeElement === retry.current) {
      title.current?.focus();
      focus.current = 'read';
    }
    setReading({ kind: 'loading' });
    setRefresh((current) => current + 1);
  }

  async function send(attempt: Attempt) {
    if (!write || reading.kind !== 'ready' || reading.reportAvailability !== 'allowed' || sending.current) return;
    sending.current = attempt;
    setSubmission({ kind: 'sending', attempt, replay: submission.kind === 'unavailable' });
    const result = await write(attempt.input, attempt.key).catch((): SourceUpdateWriteResult => ({
      kind: 'unavailable',
    }));
    if (sending.current !== attempt) return;
    sending.current = null;
    const active = form.current?.ownerDocument.activeElement;
    const inForm = active && form.current?.open && form.current.contains(active) && active !== summary.current;
    if (inForm || (active && active === retry.current)) {
      if (result.kind === 'invalid' || result.kind === 'conflict') {
        if (form.current) form.current.open = true;
        focus.current = 'url';
      } else {
        focus.current = result.kind === 'unavailable' ? 'retry' : 'complete';
      }
    }
    if (result.kind === 'recorded') {
      setReading(result.reading);
      setSubmission({ kind: 'recorded', receipt: result.receipt });
      setSourceModifiedOn('');
      setEvidenceUrl('');
      if (form.current) form.current.open = false;
      return;
    }
    if (result.kind === 'denied') setReading({ ...reading, reportAvailability: 'denied' });
    if (result.kind === 'missing') setReading({ kind: 'missing' });
    setSubmission(result.kind === 'unavailable' ? { kind: 'unavailable', attempt } : { kind: result.kind });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submission.kind === 'sending' || submission.kind === 'unavailable') return;
    const input = { evidenceUrl, sourceModifiedOn };
    if (!isSourceUpdateInput(input)) {
      const incompleteDate = !date.current?.validity.valid || sourceModifiedOn.length !== 10;
      const field = incompleteDate && url.current?.validity.valid && /^https?:\/\//i.test(evidenceUrl) ? 'date' : 'url';
      focus.current = field;
      setSubmission({ kind: 'invalid', field });
      return;
    }
    void send({ input, key: crypto.randomUUID() });
  }

  const pending = submission.kind === 'sending' || submission.kind === 'unavailable';
  const replay = submission.kind === 'unavailable' || (submission.kind === 'sending' && submission.replay);
  const canReport = write && reading.kind === 'ready' && reading.reportAvailability === 'allowed';
  const recorded =
    submission.kind === 'recorded' && reading.kind === 'ready'
      ? reading.reports.find(
          (row) => row.id === submission.receipt.id && row.recordedAt === submission.receipt.recordedAt,
        )
      : undefined;
  const invalid = submission.kind === 'invalid' ? submission.field ?? 'both' : undefined;
  const recordedDate = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4">
      <div className="space-y-1">
        <h2 id={heading} ref={title} tabIndex={-1} className={`${focusTarget} text-xl font-semibold`}>
          {m.sources_updates_title({}, options)}
        </h2>
        <p className="text-sm text-muted-foreground">{m.sources_updates_intro({}, options)}</p>
      </div>
      {canReport && (
        <details ref={form} className="min-w-0">
          <NativeDisclosureSummary
            ref={summary}
            className={`${focusTarget} min-h-11 w-fit max-w-full cursor-pointer content-center py-2 font-medium text-primary wrap-anywhere`}
          >
            {m.sources_updates_report({}, options)}
          </NativeDisclosureSummary>
          <form
            noValidate
            onSubmit={submit}
            aria-busy={submission.kind === 'sending'}
            className="grid min-w-0 gap-3 border-s-2 border-border py-2 ps-4 md:grid-cols-[minmax(0,1fr)_minmax(11rem,15rem)_auto] md:items-end"
          >
            <label className="grid min-w-0 gap-1 text-sm font-medium">
              {m.sources_updates_url({}, options)}
              <Input
                ref={url}
                type="url"
                dir="ltr"
                className="min-h-11"
                value={evidenceUrl}
                onChange={(event) => {
                  if (pending) return;
                  setEvidenceUrl(event.target.value);
                  setSubmission({ kind: 'idle' });
                }}
                required
                readOnly={pending}
                aria-invalid={invalid === 'url' || invalid === 'both'}
                aria-describedby={invalid && invalid !== 'date' ? `${heading}-error` : undefined}
              />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-medium">
              {m.sources_updates_date({}, options)}
              <Input
                ref={date}
                type="date"
                className="min-h-11"
                value={sourceModifiedOn}
                onChange={(event) => {
                  if (pending) return;
                  setSourceModifiedOn(event.target.value);
                  setSubmission({ kind: 'idle' });
                }}
                required
                readOnly={pending}
                aria-invalid={invalid === 'date' || invalid === 'both'}
                aria-describedby={invalid && invalid !== 'url' ? `${heading}-error` : undefined}
              />
            </label>
            {!replay && (
              <Button type="submit" aria-disabled={pending} className={`${control} md:max-w-52`}>
                {m.sources_updates_send({}, options)}
              </Button>
            )}
          </form>
        </details>
      )}
      {invalid && (
        <p id={`${heading}-error`} role="alert" className="text-sm text-destructive">
          {invalid === 'date'
            ? m.rwsourceform_date({}, options)
            : invalid === 'url'
              ? m.rwsourceform_url({}, options)
              : m.sources_updates_invalid({}, options)}
        </p>
      )}
      {submission.kind === 'sending' && <p role="status">{m.sources_updates_sending({}, options)}</p>}
      {replay && canReport && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {submission.kind === 'unavailable' && (
            <p role="status" className="text-sm">
              {m.sources_updates_retry_help({}, options)}
            </p>
          )}
          <Button
            ref={retry}
            type="button"
            className={control}
            aria-disabled={submission.kind === 'sending'}
            onClick={() => {
              if (submission.kind === 'unavailable') void send(submission.attempt);
            }}
          >
            {m.sources_updates_retry({}, options)}
          </Button>
        </div>
      )}
      {submission.kind === 'recorded' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p role="status" className="text-sm">
            <strong>{m.sources_updates_saved({}, options)}</strong> {m.rwsourceform_scope({}, options)}
          </p>
          {recorded && (
            <Button
              ref={viewProof}
              type="button"
              variant="link"
              className={`${control} px-0`}
              onClick={() => proof.current?.focus()}
            >
              {m.rwsourceform_view({}, options)}
            </Button>
          )}
        </div>
      )}
      {submission.kind === 'denied' && <p role="alert">{m.sources_updates_denied({}, options)}</p>}
      {submission.kind === 'conflict' && <p role="alert">{m.sources_updates_conflict({}, options)}</p>}
      {reading.kind === 'loading' ? (
        <p role="status">{m.sources_updates_loading({}, options)}</p>
      ) : reading.kind === 'ready' ? (
        reading.reports.length ? (
          <ul className="divide-y divide-border">
            {reading.reports.map((report) => (
              <li
                key={report.id}
                className="grid min-w-0 gap-x-5 py-3 text-sm md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
              >
                <div>
                  <span className="me-2 text-muted-foreground">{m.sources_updates_date({}, options)}</span>
                  <time dateTime={report.sourceModifiedOn} dir="ltr">
                    {report.sourceModifiedOn}
                  </time>
                </div>
                <a
                  ref={recorded === report ? proof : undefined}
                  href={report.evidenceUrl}
                  rel="noreferrer"
                  className={`${focusTarget} inline-flex min-h-11 min-w-0 items-center break-all text-primary underline underline-offset-4 md:col-start-1 md:row-start-2`}
                >
                  <bdi dir="ltr" className="min-w-0">
                    {report.evidenceUrl}
                  </bdi>
                </a>
                <p className="text-muted-foreground md:col-start-2 md:row-start-1 md:text-end">
                  {m.sources_updates_recorded({ date: recordedDate.format(new Date(report.recordedAt)) }, options)}
                </p>
                {canReport && recorded === report && (
                  <Button
                    type="button"
                    variant="link"
                    className={`${control} justify-self-start px-0 md:justify-self-end`}
                    onClick={() => {
                      if (form.current) form.current.open = true;
                      url.current?.focus();
                    }}
                  >
                    {m.rwsourceform_back({}, options)}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{m.sources_updates_empty({}, options)}</p>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status">
            {reading.kind === 'missing'
              ? m.sources_updates_missing({}, options)
              : m.sources_updates_unavailable({}, options)}
          </p>
          {reading.kind !== 'missing' && (
            <Button ref={retry} type="button" variant="outline" className={control} onClick={retryRead}>
              {m.sources_retry({}, options)}
            </Button>
          )}
        </div>
      )}
      {write && reading.kind === 'ready' && reading.reportAvailability === 'unavailable' && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="status">{m.sources_updates_permissions({}, options)}</p>
          <Button ref={retry} type="button" variant="outline" className={control} onClick={retryRead}>
            {m.sources_retry({}, options)}
          </Button>
        </div>
      )}
    </section>
  );
}
