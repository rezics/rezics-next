import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { SourceUpdateInput, SourceUpdatesReadResult, SourceUpdateWriteResult } from './source-updates-actions';

export type SourceUpdateReportsPort = {
  read: () => Promise<SourceUpdatesReadResult>;
  write?: (input: SourceUpdateInput, key: string) => Promise<SourceUpdateWriteResult>;
};

type Attempt = { input: SourceUpdateInput; key: string };
type WriteState =
  | { kind: 'idle' | 'recorded' | 'invalid' | 'denied' | 'missing' | 'conflict' }
  | { kind: 'sending' | 'unavailable'; attempt: Attempt };

export function SourceUpdateReports({ locale, read, write }: SourceUpdateReportsPort & { locale: string }) {
  const options = { locale: locale as never };
  const heading = useId();
  const form = useRef<HTMLDetailsElement>(null);
  const [reading, setReading] = useState<SourceUpdatesReadResult | { kind: 'loading' }>({ kind: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [sourceModifiedOn, setSourceModifiedOn] = useState('');
  const [submission, setSubmission] = useState<WriteState>({ kind: 'idle' });
  const sending = useRef(false);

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
  }, [read, refresh]);

  function retryRead() {
    setReading({ kind: 'loading' });
    setRefresh((current) => current + 1);
  }

  async function send(attempt: Attempt) {
    if (!write || reading.kind !== 'ready' || reading.reportAvailability !== 'allowed' || sending.current) return;
    sending.current = true;
    setSubmission({ kind: 'sending', attempt });
    const result = await write(attempt.input, attempt.key).catch((): SourceUpdateWriteResult => ({
      kind: 'unavailable',
    }));
    sending.current = false;
    if (result.kind === 'recorded') {
      setReading(result.reading);
      setSourceModifiedOn('');
      setEvidenceUrl('');
      if (form.current) form.current.open = false;
    } else if (result.kind === 'denied') {
      setReading({ ...reading, reportAvailability: 'denied' });
    } else if (result.kind === 'missing') {
      setReading({ kind: 'missing' });
    }
    setSubmission(result.kind === 'unavailable' ? { kind: 'unavailable', attempt } : { kind: result.kind });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submission.kind === 'sending' || submission.kind === 'unavailable') return;
    void send({ input: { evidenceUrl, sourceModifiedOn }, key: crypto.randomUUID() });
  }

  const pending = submission.kind === 'sending' || submission.kind === 'unavailable';
  const recordedDate = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4">
      <div className="space-y-1">
        <h2 id={heading} className="text-xl font-semibold">
          {m.sources_updates_title({}, options)}
        </h2>
        <p className="text-sm text-muted-foreground">{m.sources_updates_intro({}, options)}</p>
      </div>
      {reading.kind === 'loading' ? (
        <p role="status">{m.sources_updates_loading({}, options)}</p>
      ) : reading.kind === 'ready' ? (
        reading.reports.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {reading.reports.map((report) => (
              <li key={report.id} className="min-w-0 space-y-1 rounded-md border p-3 text-sm">
                <div>
                  <span className="me-2 text-muted-foreground">{m.sources_updates_date({}, options)}</span>
                  <time dateTime={report.sourceModifiedOn} dir="ltr">
                    {report.sourceModifiedOn}
                  </time>
                </div>
                <a
                  href={report.evidenceUrl}
                  rel="noreferrer"
                  className="break-all text-primary underline underline-offset-4"
                >
                  <bdi>{report.evidenceUrl}</bdi>
                </a>
                <p className="text-muted-foreground">
                  {m.sources_updates_recorded({ date: recordedDate.format(new Date(report.recordedAt)) }, options)}
                </p>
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
            <Button type="button" variant="outline" size="sm" onClick={retryRead}>
              {m.sources_retry({}, options)}
            </Button>
          )}
        </div>
      )}
      {write && reading.kind === 'ready' && reading.reportAvailability === 'unavailable' && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="status">{m.sources_updates_permissions({}, options)}</p>
          <Button type="button" variant="outline" size="sm" onClick={retryRead}>
            {m.sources_retry({}, options)}
          </Button>
        </div>
      )}
      {write && reading.kind === 'ready' && reading.reportAvailability === 'allowed' && (
        <details ref={form} className="space-y-3">
          <NativeDisclosureSummary className="w-fit cursor-pointer font-medium">
            {m.sources_updates_report({}, options)}
          </NativeDisclosureSummary>
          <form onSubmit={submit} className="max-w-xl space-y-3">
            <label className="block space-y-1 text-sm font-medium">
              <span>{m.sources_updates_url({}, options)}</span>
              <Input
                type="url"
                dir="ltr"
                value={evidenceUrl}
                onChange={(event) => setEvidenceUrl(event.target.value)}
                maxLength={2048}
                required
                disabled={pending}
              />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>{m.sources_updates_date({}, options)}</span>
              <Input
                type="date"
                value={sourceModifiedOn}
                onChange={(event) => setSourceModifiedOn(event.target.value)}
                required
                disabled={pending}
              />
            </label>
            {submission.kind === 'unavailable' ? (
              <div className="space-y-2">
                <p role="status">{m.sources_updates_retry_help({}, options)}</p>
                <Button type="button" onClick={() => void send(submission.attempt)}>
                  {m.sources_updates_retry({}, options)}
                </Button>
              </div>
            ) : (
              <Button type="submit" disabled={pending}>
                {m.sources_updates_send({}, options)}
              </Button>
            )}
          </form>
        </details>
      )}
      {submission.kind === 'sending' && <p role="status">{m.sources_updates_sending({}, options)}</p>}
      {submission.kind === 'recorded' && <p role="status">{m.sources_updates_saved({}, options)}</p>}
      {submission.kind === 'invalid' && <p role="alert">{m.sources_updates_invalid({}, options)}</p>}
      {submission.kind === 'denied' && <p role="alert">{m.sources_updates_denied({}, options)}</p>}
      {submission.kind === 'conflict' && <p role="alert">{m.sources_updates_conflict({}, options)}</p>}
    </section>
  );
}
