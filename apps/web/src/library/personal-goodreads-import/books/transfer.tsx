import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { selectBookFields, type BookChoice, type parseBookTransfer } from '@rezics/client/book-transfer';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ImportAction as Button, ImportCheck } from '../../../features/import-review/controls';
import { ImportDeparture } from '../../../features/import-review/departure';
import { m } from '../../../paraglide/messages.js';
import { PageHeading } from '../../../shell/page-heading';
import { useLibraryWorkspaceAdmission } from '../../application';
import { ImportPageContent } from '../../personal-list-import/catalogue-target';
import { importReviewPages } from '../../personal-list-import/page-navigation';
import { ImportJourney } from '../../personal-list-import/presentation';
import { ImportReturn } from '../../personal-list-import/return';
import type { VndbVisit } from '../../personal-list-import/visit';
import { needsCheck, TransferRow } from './row';
import { useTransferRun } from './run';
import { Consent, Results, allExtras, noExtras } from './summary';

type Filter = 'all' | 'attention' | 'reliable';
type Props = { source: ReturnType<typeof parseBookTransfer>; visit: VndbVisit; onClose: () => void };
const operations = [
  'library_import_goodreads.preview',
  'progress_session.list',
  'library_label.list',
  'library_label.create',
  'library_label.assignment_list',
  'library_label.assign',
] as const;

export function BookTransfer({ source, visit, onClose }: Props) {
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const current = () =>
    visit.current() && store.read() === value && store.headers(visit.subject)?.['x-csrf-token'] === visit.csrfToken;
  if (value.subject !== visit.subject || !value.allowed[0] || !current())
    return <p role="alert">{m.library_goodreads_unavailable()}</p>;
  return (
    <Review
      key={value.dispatch.join('-')}
      source={source}
      visit={{ ...visit, current }}
      onClose={onClose}
      history={value.allowed[1] === true}
      labels={value.allowed.slice(2).every(Boolean)}
    />
  );
}

function Review({ source, visit, onClose, history, labels }: Props & { history: boolean; labels: boolean }) {
  const router = useRouter({ warn: false });
  const id = useId();
  const { rows, ignored, provider } = source;
  const { run, progress, show, advance, stop } = useTransferRun(rows, visit);
  const { step, state, count } = progress;
  const [selected, setSelected] = useState(() => new Map<number, BookChoice>());
  const [consent, setConsent] = useState(noExtras);
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');
  const heading = useRef<HTMLHeadingElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    status.current?.focus();
  }, [offset, filter]);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const busy = state === 'running' || state === 'waiting';
  const scanning = step === 'matching' || step === 'applying';
  const review = step === 'review';
  const results = step === 'results';
  const confirm = step === 'confirm';
  const providerName = provider === 'storygraph' ? 'StoryGraph' : 'Goodreads';
  const occupied = useMemo(() => new Set([...selected.values()].map((choice) => choice.targetId)), [selected]);
  const reliable = run.reliable;
  const approved = () =>
    rows.flatMap((row) => {
      const choice = selected.get(row.ordinal);
      return choice ? [selectBookFields(row, choice, consent)] : [];
    });
  const automatic = review
    ? [...reliable].filter(([ordinal, choice]) => {
        const prior = selected.get(ordinal);
        return prior ? prior.automatic : !occupied.has(choice.targetId);
      })
    : [];
  const allSelected = automatic.length > 0 && automatic.every(([ordinal]) => selected.has(ordinal));
  function selectReliable(checked: boolean) {
    const next = new Map(selected);
    for (const [ordinal, choice] of automatic) {
      if (checked) next.set(ordinal, choice);
      else next.delete(ordinal);
    }
    setSelected(next);
  }
  function changeFilter(value: Filter) {
    setFilter(value);
    setOffset(0);
  }
  const shown =
    !scanning && step !== 'denied'
      ? rows.filter((row) => {
          if (confirm) return selected.has(row.ordinal);
          if (filter === 'all') return true;
          if (filter === 'reliable') return reliable.has(row.ordinal);
          if (results)
            return !selected.has(row.ordinal) || needsCheck(run.outcomes.get(row.ordinal)) || row.issues.length;
          return !reliable.has(row.ordinal) || row.issues.length;
        })
      : [];
  const visible = shown.slice(offset, offset + 8);
  const pages = importReviewPages({
    offset,
    size: 8,
    total: shown.length,
    shown: visible.length,
    nextOffset: offset + 8 < shown.length ? offset + 8 : null,
    busy,
    onOffset: setOffset,
  });
  const title =
    step === 'matching'
      ? m.book_transfer_match()
      : review
        ? m.library_import_review()
        : results
          ? m.library_import_results()
          : m.library_import_confirm();
  const action = review ? (
    <Button
      type="button"
      disabled={!selected.size}
      onClick={() => {
        setConsent(noExtras);
        changeFilter('all');
        show('confirm');
      }}
    >
      {m.library_import_confirm()}
    </Button>
  ) : confirm ? (
    <Button type="button" onClick={() => void advance('applying', approved())}>
      {m.book_transfer_apply({ count: selected.size })}
    </Button>
  ) : null;
  return (
    <ImportPageContent upload={provider} className="mx-auto w-full min-w-0 max-w-4xl space-y-3 px-4 py-5 sm:py-6">
      <PageHeading>{m.library_goodreads_title()}</PageHeading>
      <ImportJourney stage={step === 'matching' ? 'review' : step} help={m.book_transfer_help()} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold">
          {providerName}
          {review || confirm ? <span className="sr-only"> · {title}</span> : <> · {title}</>}
        </h2>
        {(review || confirm) && (
          <p role="status" className="tabular-nums">
            {m.book_transfer_selected({ count: selected.size, total: rows.length })}
          </p>
        )}
      </div>
      {step === 'denied' ? (
        <p role="alert">{m.library_goodreads_unavailable()}</p>
      ) : scanning ? (
        <section className="grid min-w-0 gap-3">
          <p role="status" aria-live="polite">
            {step === 'matching'
              ? m.book_transfer_matching({ count, total: rows.length })
              : m.book_transfer_progress({ count, total: selected.size })}
          </p>
          <progress
            className="h-2 w-full accent-primary"
            aria-label={title}
            max={step === 'matching' ? rows.length : selected.size}
            value={count}
          />
          {state === 'waiting' && <p>{m.book_transfer_wait()}</p>}
          {state === 'failed' && (
            <p role="alert">
              {step === 'matching' ? m.library_goodreads_preview_failed() : m.library_goodreads_apply_uncertain()}
            </p>
          )}
          <div>
            {busy ? (
              <Button type="button" variant="outline" onClick={stop}>
                {m.book_transfer_pause()}
              </Button>
            ) : (
              <Button type="button" onClick={() => void advance(step)}>
                {m.book_transfer_resume()}
              </Button>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{m.book_transfer_return()}</p>
        </section>
      ) : (
        <>
          {review && automatic.length > 0 && (
            <ImportCheck
              id={id + '-select'}
              checked={allSelected}
              onToggle={selectReliable}
              label={m.book_transfer_select({ count: automatic.length })}
            />
          )}
          {confirm && (
            <Consent
              history={history}
              labels={labels}
              available={rows.flatMap((row) => {
                const choice = selected.get(row.ordinal);
                return choice ? [selectBookFields(row, choice, allExtras)] : [];
              })}
              consent={consent}
              onChange={setConsent}
            />
          )}
          {results && (
            <Results
              history={history}
              outcomes={run.outcomes}
              selections={approved()}
              total={rows.length}
              sourceIssues={new Set(rows.filter((row) => row.issues.length > 0).map((row) => row.ordinal))}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {confirm ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOffset(0);
                  show('review');
                }}
              >
                {m.library_anilist_return_review()}
              </Button>
            ) : (
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['all', m.book_transfer_all()],
                    ['attention', m.book_transfer_attention()],
                    ['reliable', m.book_transfer_ready()],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    type="button"
                    key={key}
                    aria-pressed={filter === key}
                    variant={filter === key ? 'secondary' : 'ghost'}
                    onClick={() => changeFilter(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
            {action}
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p
              ref={status}
              role="status"
              tabIndex={-1}
              className="scroll-mt-24 text-sm tabular-nums text-muted-foreground"
            >
              {pages.range}
            </p>
            {ignored.length > 0 && (
              <NativeDisclosure label={m.book_transfer_ignored()} className="min-w-0">
                <p className="max-w-prose text-sm wrap-anywhere">{ignored.join(' · ')}</p>
              </NativeDisclosure>
            )}
          </div>
          {pages.top && <div className={pages.bottom ? 'hidden sm:block' : undefined}>{pages.top}</div>}
          <ul className="divide-y border-y">
            {visible.map((row) => (
              <TransferRow
                key={row.ordinal}
                row={row}
                match={run.matches[row.ordinal]!}
                choice={selected.get(row.ordinal)}
                receipt={run.outcomes.get(row.ordinal)}
                editable={review}
                consent={consent}
                occupied={occupied}
                onChange={(choice) =>
                  setSelected((existing) => {
                    const next = new Map(existing);
                    if (choice) next.set(row.ordinal, choice);
                    else next.delete(row.ordinal);
                    return next;
                  })
                }
              />
            ))}
          </ul>
          {pages.bottom}
        </>
      )}
      <footer className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Button type="button" disabled={busy} variant="outline" onClick={onClose}>
          {m.library_goodreads_discard()}
        </Button>
        {!busy && <ImportReturn />}
      </footer>
      {router && (
        <ImportDeparture
          active={!results && step !== 'denied'}
          locked={busy}
          title={m.library_goodreads_discard()}
          description={busy ? m.library_anilist_leave_pending() : m.book_transfer_return()}
          stayLabel={m.library_anilist_stay()}
          leaveLabel={m.library_anilist_leave()}
          onDiscard={onClose}
        />
      )}
    </ImportPageContent>
  );
}
