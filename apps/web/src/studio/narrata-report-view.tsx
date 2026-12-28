import { useEffect, useId, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { saveLimits, type TrialStep } from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Locale } from '../paraglide/runtime.js';
import { downloadLocalBlob } from '../shell/local-download';
import { DraftIssue } from './narrata-draft';
import { choiceCopy } from './narrata-choice-copy';
import { changedSource, makeReport, noteLimit, reportBlob, verifyReport, type PlaytestReport } from './narrata-report';
import { reportCopy } from './narrata-report-copy';
import { trialCopy } from './narrata-trial-copy';
import type { TrialBinding, TrialBook, TrialPlay } from './narrata-trial-session';

function outcome(step: TrialStep, locale: Locale, peers: string[], book: TrialBook | undefined) {
  const label = choiceCopy[locale][step.transition];
  const id = step.destinationId;
  if (!id || step.transition === 'continue') return label;
  const title = book?.rows.get(id)?.title;
  return [label, title, shortenIdentifier(id, peers)].filter(Boolean).join(' · ');
}

export function ReportSteps({
  report,
  locale,
  book,
}: {
  report: PlaytestReport;
  locale: Locale;
  book: TrialBook | undefined;
}) {
  const copy = trialCopy(locale);
  const { entry, steps, stop } = report.route;
  const places = [entry, ...steps.flatMap((s) => (s.destinationId ? [s.destinationId] : []))];
  const title = (id: string) => book?.rows.get(id)?.title ?? shortenIdentifier(id, places);
  return (
    <section className="grid min-w-0 content-start gap-2 wrap-anywhere">
      <h2 className="font-semibold">
        {copy.trace} · {steps.length}
      </h2>
      <p>
        {copy.opening} · <bdi>{title(entry)}</bdi>
        {report.language && ' · ' + report.language}
      </p>
      <ol className="max-h-72 divide-y overflow-y-auto border-y" tabIndex={0} aria-label={copy.trace}>
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3 py-2">
            <span className="w-6 shrink-0 text-end tabular-nums text-muted-foreground">{i + 1}</span>
            <div className="grid min-w-0 gap-0.5">
              {step.optionIds.map((id) => (
                <span key={id}>
                  {book && <bdi>{book.option(step.occurrenceId, id)} · </bdi>}
                  <code className="text-xs">{shortenIdentifier(id, step.optionIds)}</code>
                </span>
              ))}
              <span className="text-muted-foreground">{outcome(step, locale, places, book)}</span>
            </div>
          </li>
        ))}
      </ol>
      <p>
        {!stop
          ? reportCopy(locale).attempted
          : stop.kind === 'finished'
            ? copy.finished
            : stop.kind === 'return'
              ? choiceCopy[locale].return
              : copy.open + ' · ' + shortenIdentifier(stop.choicePointId)}
      </p>
      <NativeDisclosure label={copy.coordinates}>
        <pre className="max-h-52 overflow-y-auto text-xs whitespace-pre-wrap">{JSON.stringify(report, null, 2)}</pre>
      </NativeDisclosure>
    </section>
  );
}

type Props = {
  binding: TrialBinding;
  play: TrialPlay;
  run: (work: (signal: AbortSignal) => Promise<void>) => void;
  back: () => void;
  edited: () => void;
};

export function ReportView({ binding, play, run, back, edited }: Props) {
  const { locale } = binding;
  const copy = reportCopy(locale);
  const trial = trialCopy(locale);
  const [note, setNote] = useState('');
  const help = useId();
  const [transfer, setTransfer] = useState<'ready' | 'requested' | 'failed'>('ready');
  const downloadButton = useRef<HTMLButtonElement>(null);
  // Verifying the placements disables the fieldset and can drop keyboard focus.
  useEffect(() => {
    if (transfer !== 'ready' && document.activeElement === document.body)
      downloadButton.current?.focus({ preventScroll: true });
  }, [transfer]);
  const result = makeReport(play, note);
  const report = typeof result === 'object' ? result : undefined;
  const limit =
    copy.limit + ' · ' + trial.step + ' × ' + saveLimits.trialVisits + ' · ' + saveLimits.trialBytes / 1024 + ' KiB';
  function download() {
    if (!report) return;
    run(async (signal) => {
      setTransfer('ready');
      await verifyReport(play.book, report.route, signal);
      signal.throwIfAborted();
      if (!binding.current()) throw new DraftIssue('retired');
      try {
        if (!('download' in HTMLAnchorElement.prototype)) throw new Error();
        downloadLocalBlob(reportBlob(report), 'playtest.json');
        // A host may still ask where to save or let the author cancel.
        setTransfer('requested');
      } catch {
        setTransfer('failed');
      }
    });
  }
  return (
    <div className="grid min-w-0 gap-5 text-sm md:grid-cols-2 md:gap-8">
      <div className="grid min-w-0 content-start gap-3">
        <p>{copy.privacy}</p>
        <label className="grid gap-2">
          <span className="flex flex-wrap items-baseline justify-between gap-1 font-medium">
            {copy.note}
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {note.length}/{noteLimit}
            </span>
          </span>
          <Textarea
            className="min-h-28"
            aria-describedby={help}
            maxLength={noteLimit}
            value={note}
            onChange={(event) => {
              edited();
              setTransfer('ready');
              setNote(event.target.value);
            }}
          />
        </label>
        <p className="text-muted-foreground" id={help}>
          {copy.noteHelp}
        </p>
        {typeof result === 'string' && (
          <p role="alert" className="text-destructive">
            {result === 'limit' ? limit : copy[result]}
          </p>
        )}
        {transfer === 'failed' && (
          <p role="alert" className="text-destructive">
            {copy.unavailable}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button ref={downloadButton} type="button" className="ui-control" disabled={!report} onClick={download}>
            <Download aria-hidden />
            {transfer === 'requested' ? copy.again : copy.download}
          </Button>
          <Button type="button" variant="outline" className="ui-control" onClick={back}>
            {copy.returnToTrial}
          </Button>
        </div>
        {transfer === 'requested' && <p role="status">{copy.requested}</p>}
      </div>
      {report && <ReportSteps report={report} locale={locale} book={play.book} />}
    </div>
  );
}

export function ReportResult({ play, report }: { play: TrialPlay; report: PlaytestReport }) {
  const { book, problem } = play;
  const { locale } = book.binding;
  const copy = reportCopy(locale);
  const trial = trialCopy(locale);
  const expected = problem && problem.reason !== 'missing' ? report.route.steps[problem.step] : undefined;
  const changed = changedSource(report, book.binding);
  if (problem && !expected && !report.note && !changed) return null;
  const actual = play.currentOutcome;
  const places = [expected?.destinationId, actual?.destinationId].filter((id): id is string => !!id);
  return (
    <div className="grid gap-1 border-s-2 ps-3 text-sm wrap-anywhere">
      {!problem && <strong>{report.route.stop ? copy.match : copy.reached}</strong>}
      {changed && <p className="text-muted-foreground">{copy.changed}</p>}
      {expected && problem && (
        <p>
          {trial.original} · {trial.step} {problem.step + 1} · {outcome(expected, locale, places, book)}
        </p>
      )}
      {actual && (
        <p>
          {trial.currentPath} · {outcome(actual, locale, places, book)}
        </p>
      )}
      {report.note && (
        <blockquote className="whitespace-pre-wrap" dir="auto">
          {report.note}
        </blockquote>
      )}
    </div>
  );
}
