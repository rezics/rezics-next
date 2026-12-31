import {
  startReadingChoices,
  mergeReadingChoices,
  readingChoiceAlternates,
  type ChoiceEvidence,
  type ReadingSelection,
  type ReadingChoiceScan,
  type Criterion,
} from '@rezics/client/reading-choice';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HostedOffers } from '../../ai/hosted';
import { PaymentResult, RememberPayment, usePaymentPending, type PaymentRecord } from '../../ai/hosted-review';
import { SubjectCover, rowRatio } from '../../library/subject-row';
import { signalCopy } from '../../library/reading-signals/copy';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import { subjectHref } from '../../subject/subject-href';
import { BookPreview } from './assistance';
import { choiceCopy } from './copy';
import { filterSummary } from './criteria';
import type { ChoicePort } from './port';
import { QueueAction } from './queue';
import { BookRefinement } from './refinement';
import { CompareMatches } from './compare-matches';
import { sourceLabel } from './source';

function criteria() {
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const labels = signalCopy[locale];
  return {
    language: copy.language,
    length: copy.max,
    mood: labels.moods,
    pace: labels.pace,
    difficulty: labels.difficulty,
    focus: labels.focus,
    warnings: labels.warnings,
    owned: copy.own,
    purchased: copy.purchased,
    unread: copy.unread,
    unresolved: copy.unsupported,
  } satisfies Record<Criterion, string>;
}

function Experience({ row, selection }: { row: ChoiceEvidence; selection: ReadingSelection }) {
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const labels = signalCopy[locale];
  const { signals, book, missing, warningSource } = row;
  const { plan } = selection;
  const numbers = new Intl.NumberFormat(locale);
  const traits =
    signals &&
    [
      ...signals.moods.filter((v) => plan.moods.includes(v.value)),
      ...signals.pace.filter((v) => v.value === plan.pace),
      ...signals.difficulty.filter((v) => v.value === plan.difficulty),
      ...signals.focus.filter((v) => plan.focus.includes(v.value)),
    ].filter((v) => v.count > 0);
  const names = criteria();
  const records = [
    ...(book.purchased ? [copy.purchased] : book.owned ? [copy.own] : []),
    ...(book.planned ? [m.library_state_planned()] : []),
    ...(book.started === false && book.read === false ? [copy.unread] : book.read ? [m.library_state_completed()] : []),
  ];
  return (
    <>
      {book.reference && (
        <p>
          {copy.follows} · <bdi>{book.reference.title || shortenIdentifier(book.reference.subjectId)}</bdi>
        </p>
      )}
      {records.length > 0 && <p>{records.join(' · ')}</p>}
      {signals && traits && traits.length > 0 && (
        <p>
          {traits.map(({ value, count }) => labels[value] + ' (' + numbers.format(count) + ')').join(' · ')}
          <span className="text-muted-foreground">
            {' '}
            · {labels.reports} {numbers.format(signals.readers)}
          </span>
        </p>
      )}
      {warningSource && (
        <p>
          {warningSource === 'creator'
            ? copy.clearAuthor
            : copy.clearReaders + ' · ' + numbers.format(signals?.noWarnings ?? 0)}
        </p>
      )}
      {missing.length > 0 && (
        <p className="font-medium">
          {copy.uncertainWhy} · {missing.map((field) => names[field]).join(' · ')}
        </p>
      )}
      {plan.purchased === 'prefer' && book.purchased === null && (
        <p className="text-muted-foreground">
          {copy.purchased} · {m.library_insights_unknown()}
        </p>
      )}
      {plan.owned === 'prefer' && book.owned === null && (
        <p className="text-muted-foreground">
          {copy.own} · {m.library_insights_unknown()}
        </p>
      )}
      {plan.unread === 'prefer' && book.started === null && (
        <p className="text-muted-foreground">
          {copy.unread} · {m.library_insights_unknown()}
        </p>
      )}
    </>
  );
}

type Journey = { port: ChoicePort; selection: ReadingSelection; intent: string };
function Choices({ rows, port, selection, intent }: Journey & { rows: ChoiceEvidence[] }) {
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const alternates = selection.source.kind === 'editions' ? undefined : readingChoiceAlternates(rows);
  return (
    <ol className="divide-y">
      {rows.map((row) => {
        const { book } = row;
        const title = book.title || m.subject_value_unlabelled();
        const subject = { id: book.subjectId, type: book.type, types: [book.type], label: title, cover: book.cover };
        const peers = rows.filter((v) => v.book.title === book.title).map((v) => v.book.subjectId);
        const reference = peers.length > 1 || !book.title ? shortenIdentifier(book.subjectId, peers) : null;
        const first = alternates?.get(book.subjectId);
        const kind =
          book.type === 'schema:Book'
            ? first
              ? copy.sameWork
              : m.library_books_work()
            : first
              ? copy.otherEdition
              : m.library_books_edition();
        const description = [
          book.languages?.map((lang) => languageName(lang, locale) ?? lang).join(' / '),
          book.characterCount !== null
            ? m.book_overview_characters({ count: book.characterCount.toLocaleString(locale) })
            : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <li key={book.subjectId} className="min-w-0 space-y-1.5 py-3 wrap-anywhere">
            <div className="flex min-w-0 items-start gap-3">
              <SubjectCover subject={subject} ratio={rowRatio([subject])} size="xs" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <a
                  className="block text-base font-semibold underline-offset-4 hover:underline"
                  href={subjectHref(subject, locale).href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={copy.open}
                >
                  <bdi>{title}</bdi> <ArrowUpRight aria-hidden className="inline size-4 text-muted-foreground" />
                  <span className="sr-only"> · {copy.open}</span>
                </a>
                <p className="text-muted-foreground">
                  {kind}
                  {first?.title && first.title !== book.title && (
                    <>
                      {' '}
                      · <bdi>{first.title}</bdi>
                    </>
                  )}
                  {description && ' · ' + description}
                  {reference && (
                    <>
                      {' '}
                      · <bdi className="inline-block max-w-full">{reference}</bdi>
                    </>
                  )}
                </p>
                <Experience row={row} selection={selection} />
              </div>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-1">
              <QueueAction
                port={port}
                subjectId={book.subjectId}
                title={reference ? title + ' · ' + reference : title}
              />
              <BookPreview row={row} intent={intent} current={port.current} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type Scan = ReadingChoiceScan & { pausedUntil?: number };

// Keep the two shortlists and the current frontier. A search never truncates a source to a visible page.
export function PickResults({
  edit,
  refine,
  ...journey
}: Journey & {
  edit: () => void;
  refine: (plan: ReadingSelection['plan']) => void;
}) {
  const { selection, port } = journey;
  const pending = usePaymentPending();
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const priorities = [selection.plan.owned, selection.plan.purchased, selection.plan.unread].filter(
    (value) => value === 'prefer',
  ).length;
  const [scan, update] = useState<Scan>(startReadingChoices);
  const [revision, advance] = useState(0);
  const [comparison, remember] = useState<{ revision: number; result: PaymentRecord['result'] }>();
  const rememberComparison = useCallback(({ result }: PaymentRecord) => remember({ revision, result }), [revision]);
  const [status, setStatus] = useState<'reading' | 'idle' | 'failed' | 'waiting'>('reading');
  const task = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const initial = useRef(port);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  async function more(from: Scan, throughEnd = false) {
    if (task.current || from.ended || (from.pausedUntil ?? 0) > Date.now() || !initial.current.current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    task.current = controller;
    advance((value) => value + 1);
    setStatus('reading');
    const active = () => !signal.aborted && initial.current.current();
    try {
      let next = from;
      for (let window = 0; throughEnd || window < 4; window++) {
        const result = await initial.current.load(
          { ...selection, ...(next.cursor && { cursor: next.cursor }) },
          signal,
        );
        if (!active()) return;
        if (result.kind === 'unavailable') throw new Error('Reading selection unavailable');
        if (result.kind === 'retry') {
          update({ ...next, pausedUntil: Date.now() + result.after * 1000 });
          setStatus('waiting');
          return;
        }
        next = mergeReadingChoices(next, result.page);
        if (result.page.retryAfterSeconds)
          next = { ...next, pausedUntil: Date.now() + result.page.retryAfterSeconds * 1000 };
        update(next);
        if (next.pausedUntil) {
          setStatus('waiting');
          return;
        }
        if (
          next.ended ||
          (!throughEnd &&
            next.matches.length === 5 &&
            next.matches.every((row) => row.preferred.length === priorities) &&
            (selection.source.kind === 'editions' || !readingChoiceAlternates(next.matches).size))
        )
          break;
      }
      setStatus('idle');
    } catch {
      if (active()) setStatus('failed');
    } finally {
      if (task.current === controller) task.current = null;
    }
  }
  useEffect(() => {
    void more(scan);
    return () => {
      task.current?.abort();
      task.current = null;
    };
  }, []);
  useEffect(() => {
    const deadline = scan.pausedUntil;
    if (!deadline || status !== 'waiting') return;
    // Keep the full native deadline even if one browser timer cannot span the wait.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setStatus('idle');
      else timer = setTimeout(wake, Math.min(remaining, 2_147_483_647));
    };
    wake();
    return () => clearTimeout(timer);
  }, [scan.pausedUntil, status]);
  const names = criteria();
  const number = new Intl.NumberFormat(locale);
  const button = 'ui-control h-auto max-w-full whitespace-normal py-1.5';
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 ref={heading} tabIndex={-1} className="text-base font-semibold">
          {sourceLabel(selection.source.kind)}
        </h3>
        <Button type="button" variant="ghost" size="sm" className={button} disabled={pending} onClick={edit}>
          {copy.edit}
        </Button>
      </div>
      <p className="wrap-anywhere">{filterSummary(selection.plan)}</p>
      {selection.plan.unresolved.length > 0 && (
        <p>
          {copy.unsupported} · <bdi>{selection.plan.unresolved.join(' · ')}</bdi>
        </p>
      )}
      {selection.plan.avoid.length > 0 && <p className="text-muted-foreground">{copy.caution}</p>}
      <details className="text-muted-foreground">
        <NativeDisclosureSummary className="ui-touch-target py-1">
          {copy.scope} · {number.format(scan.examined)} · {copy.why}
        </NativeDisclosureSummary>
        <div className="grid gap-1 pb-2">
          <p>{copy.ranking}</p>
          <p>
            {copy.excluded} · {number.format(scan.rejected)}
          </p>
          <p>
            {Object.entries(scan.exclusions)
              .map(([criterion, count]) => names[criterion as Criterion] + ' (' + number.format(count) + ')')
              .join(' · ')}
          </p>
        </div>
      </details>
      {!!scan.unavailable && (
        <p>
          {copy.unavailable} · {number.format(scan.unavailable)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">
          {status === 'failed'
            ? copy.failed
            : status === 'reading'
              ? copy.progress
              : status === 'waiting'
                ? copy.wait
                : scan.ended
                  ? copy.complete
                  : copy.partial}
        </p>
        {!scan.ended &&
          status !== 'waiting' &&
          (status === 'reading' ? (
            <Button
              type="button"
              className={button}
              variant="outline"
              onClick={() => {
                task.current?.abort();
                task.current = null;
                setStatus('idle');
              }}
            >
              {copy.stop}
            </Button>
          ) : (
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button
                type="button"
                className={button}
                variant="outline"
                disabled={pending}
                onClick={() => void more(scan)}
              >
                {status === 'failed' ? copy.retry : copy.continue}
              </Button>
              {status === 'idle' && selection.source.kind !== 'catalogue' && (
                <Button
                  type="button"
                  className={button}
                  variant="ghost"
                  disabled={pending}
                  onClick={() => void more(scan, true)}
                >
                  {copy.remaining}
                </Button>
              )}
            </div>
          ))}
      </div>
      {status !== 'reading' && !pending && (
        <BookRefinement selection={selection} scan={scan} current={port.current} refine={refine} />
      )}
      {comparison && comparison.revision !== revision && (
        <NativeDisclosure label={m.economy_inference_shortlist() + ' · ' + m.economy_inference_details()}>
          <PaymentResult result={comparison.result} />
        </NativeDisclosure>
      )}
      <HostedOffers value={status !== 'reading'}>
        {scan.matches.length > 0 ? (
          <section className="pt-1">
            <h4 className="font-semibold">
              {copy.matches} · {scan.matches.length}
            </h4>
            <RememberPayment value={rememberComparison}>
              <CompareMatches
                revision={revision}
                rows={scan.matches}
                port={port}
                intent={journey.intent}
                reading={status === 'reading'}
              >
                {(rows) => <Choices {...journey} rows={rows} />}
              </CompareMatches>
            </RememberPayment>
          </section>
        ) : (
          status !== 'reading' && <p className="py-2 font-medium">{copy.empty}</p>
        )}
        {scan.uncertain.length > 0 && (
          <details className="border-t">
            <NativeDisclosureSummary className="ui-touch-target py-2 font-semibold">
              {copy.unchecked} · {scan.uncertain.length}
            </NativeDisclosureSummary>
            <Choices {...journey} rows={scan.uncertain} />
          </details>
        )}
      </HostedOffers>
    </div>
  );
}
