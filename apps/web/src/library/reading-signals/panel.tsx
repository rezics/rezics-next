import type { ReadingSignals } from '@rezics/operations/reading-signals';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ReadingFeedbackAction, readingSignalsChanged } from './action';
import { readingSignalsSummary } from './commands';
import { signalCopy } from './copy';
import type { AuthorCredit } from './editor';

function Warnings({ summary }: { summary: ReadingSignals }) {
  const copy = signalCopy[getLocale()];
  const [open, reveal] = useState(false);
  return (
    <details className="group/warnings border-t border-border" onToggle={(e) => reveal(e.currentTarget.open)}>
      <NativeDisclosureSummary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 py-2 font-medium">
        {copy.reveal}
        <ChevronDown aria-hidden className="size-4 shrink-0 group-open/warnings:rotate-180" />
      </NativeDisclosureSummary>
      {open && (
        <div className="grid gap-4 py-2 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 font-medium">{copy.creator}</h3>
            {!summary.creator ? (
              <p className="text-muted-foreground">{copy.unknown}</p>
            ) : summary.creator.warnings.length === 0 ? (
              <p>{copy.declaredNone}</p>
            ) : (
              summary.creator.warnings.map((row) => (
                <p key={row.warning}>
                  {copy[row.warning]} · {copy[row.intensity]}
                </p>
              ))
            )}
          </div>
          <div>
            <h3 className="mb-1 font-medium">{copy.reports}</h3>
            {!summary.noWarnings && !summary.warnings.length && <p className="text-muted-foreground">{copy.unknown}</p>}
            {summary.warnings.map((row) => (
              <p key={row.warning + row.intensity} className="flex justify-between gap-3">
                <span>
                  {copy[row.warning]} · {copy[row.intensity]}
                </span>
                <span className="tabular-nums">{row.count.toLocaleString(getLocale())}</span>
              </p>
            ))}
            {summary.noWarnings > 0 && (
              <p className="flex justify-between gap-3">
                <span>{copy.none}</span>
                <span className="tabular-nums">{summary.noWarnings.toLocaleString(getLocale())}</span>
              </p>
            )}
          </div>
        </div>
      )}
    </details>
  );
}

function Signals({ summary }: { summary: ReadingSignals }) {
  const locale = getLocale();
  const copy = signalCopy[locale];
  return (
    <>
      {summary.readers === 0 ? (
        <p className="text-muted-foreground">{copy.empty}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
          {(['moods', 'pace', 'difficulty', 'focus', 'dnfReason'] as const).map((field) => {
            const rows = summary[field];
            if (!rows.length) return null;
            return (
              <div key={field} className="min-w-0">
                <dt className="mb-1.5 font-medium">{copy[field]}</dt>
                <dd className="space-y-1.5">
                  {rows
                    .toSorted((a, b) => b.count - a.count)
                    .map(({ value, count }) => (
                      <div key={value} className="relative isolate flex justify-between gap-2 px-1.5 py-1">
                        <span
                          aria-hidden
                          className="absolute inset-y-0 start-0 -z-10 rounded-sm bg-primary/10"
                          style={{ width: (100 * count) / summary.readers + '%' }}
                        />
                        <span>{copy[value]}</span>
                        <span className="tabular-nums">{count.toLocaleString(locale)}</span>
                      </div>
                    ))}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      <Warnings summary={summary} />
    </>
  );
}

export function ReadingSignalsPanel({
  subjectId,
  title,
  edition,
  credits,
  returnTo,
}: {
  subjectId: string;
  title: string;
  edition: boolean;
  credits: AuthorCredit[];
  returnTo: string;
}) {
  const locale = getLocale();
  const copy = signalCopy[locale];
  const heading = useId();
  const [summary, receive] = useState<ReadingSignals | null>();
  const [version, refresh] = useState(0);
  useEffect(() => {
    const event = readingSignalsChanged(subjectId);
    const saved = () => refresh((n) => n + 1);
    window.addEventListener(event, saved);
    return () => window.removeEventListener(event, saved);
  }, [subjectId]);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () =>
      readingSignalsSummary({ data: { subjectId } })
        .then((result) => {
          if (active && result.subjectId === subjectId) receive(result);
        })
        .catch(() => {
          if (active) receive(null);
        });
    // A successful owner readback can precede delivery of the shared totals.
    void load().then(() => {
      if (active && version) timer = setTimeout(load, 2000);
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [subjectId, version]);
  let body: ReactNode;
  if (summary === null)
    body = (
      <div role="status" className="flex items-center gap-3">
        {copy.failed}
        <Button variant="outline" type="button" onClick={() => refresh((n) => n + 1)}>
          {copy.retry}
        </Button>
      </div>
    );
  else body = summary?.subjectId === subjectId ? <Signals summary={summary} /> : <p role="status">{copy.loading}</p>;
  return (
    <section data-slot="reading-signals" aria-labelledby={heading} className="min-w-0 space-y-4 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={heading} className="text-xl font-semibold tracking-tight sm:text-2xl">
            {copy.title}
          </h2>
          <p className="mt-1 text-muted-foreground">
            {edition ? copy.edition : copy.work}
            {summary && (
              <>
                {' '}
                · {copy.global} · {summary.readers.toLocaleString(locale)}
              </>
            )}
          </p>
        </div>
        <ReadingFeedbackAction subjectId={subjectId} title={title} credits={credits} returnTo={returnTo} />
      </div>
      {body}
    </section>
  );
}
