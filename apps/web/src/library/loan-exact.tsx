import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { LoanReceipt, type RecordedLoan } from './loan-receipt';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { SessionRecoveryPage } from '../session';
import { PageHeading } from '../shell/page-heading';
import { LibrarySignInLink } from './page-status';
import { useSession } from './application';
import { useLibraryWorkspaceAdmission } from './workspace/library-workspace-admission';
import { LoanControls } from './loan-controls';
import { LoanFacts, LoanIdentity, LoanReferences } from './loan-reading';
import { readExactLoanCurrent } from './loans-actions';
import { loanAddressId, loanCalendarDay, type LoansQuery } from './loans-query';
import { useManagementCurrentOrigin } from './management-current-origin';

const operations = ['copy.list', 'copy.update', 'copy.get'] as const;
const subscribe = () => () => {};
type ExactLoanReadResult = Awaited<ReturnType<typeof readExactLoanCurrent>>['result'];

export function ExactLoanCurrent({
  id,
  locale,
  returnSearch,
}: {
  id: string;
  locale: Locale;
  returnSearch?: LoansQuery;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = useSession();
  const { value } = useLibraryWorkspaceAdmission(operations);
  const subject = value.subject;
  const loanId = loanAddressId(id);
  const origin = useManagementCurrentOrigin(subject, JSON.stringify([id, locale]), 'copy.list', hydrated, operations);
  const heading = useRef<HTMLHeadingElement>(null);
  const [changedVisit, setChangedVisit] = useState<string>();
  const saved = useCallback(() => setChangedVisit(origin.id), [origin.id]);
  const back =
    changedVisit === origin.id && returnSearch?.cursor ? { ...returnSearch, cursor: undefined } : returnSearch;
  const allowed = hydrated && value.allowed[0] === true && !!subject && origin.isCurrent();
  const reviewId = allowed && returnSearch?.filter ? loanId : undefined;

  if (hydrated && session.state === 'unavailable')
    return <SessionRecoveryPage pathname={`/${locale}/library/loans/${encodeURIComponent(id)}`} locale={locale} />;

  return (
    <section className="min-w-0 max-w-4xl space-y-4 [overflow-wrap:anywhere]">
      <Link
        to="/library/loans"
        search={back ?? {}}
        state={(previous) => ({ ...previous, loanReviewId: reviewId })}
        resetScroll={!reviewId}
        preload={false}
        className="ui-control inline-flex items-center text-sm text-primary underline underline-offset-4"
      >
        {m.library_copy_exact_back_to_loans()}
      </Link>
      <PageHeading ref={heading} tabIndex={-1}>
        {m.library_loan_exact_heading()}
      </PageHeading>
      {!loanId ? (
        <p role="alert">{m.library_loan_exact_invalid()}</p>
      ) : allowed ? (
        <ExactLoanRead
          key={`${origin.id}:${value.dispatch[0]}`}
          loanId={loanId}
          locale={locale}
          subject={subject}
          origin={origin}
          cutoff={loanCalendarDay(returnSearch?.dueThrough)}
          onSaved={saved}
          focusResult={() => heading.current?.focus()}
        />
      ) : hydrated && session.state === 'signed-out' ? (
        <LibrarySignInLink pathname={`/${locale}/library/loans/${loanId}`} />
      ) : (
        <p role="status">
          {!hydrated || session.state === 'unknown' ? m.library_loan_exact_loading() : m.library_loan_exact_forbidden()}
        </p>
      )}
    </section>
  );
}

function ExactLoanRead({
  loanId,
  locale,
  subject,
  origin,
  cutoff,
  onSaved,
  focusResult,
}: {
  loanId: string;
  locale: Locale;
  subject: string;
  origin: ReturnType<typeof useManagementCurrentOrigin>;
  cutoff: string | undefined;
  onSaved: () => void;
  focusResult: () => void;
}) {
  const [recorded, setRecorded] = useState<RecordedLoan>();
  const [invalidVersion, setInvalidVersion] = useState<number | null>(null);
  const [queryKey] = useState(() => ['loan-exact', origin.id, crypto.randomUUID()] as const);
  const queryClient = useQueryClient();
  const refreshFocus = useRef<HTMLButtonElement | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<ExactLoanReadResult> => {
      const current = origin.capture();
      if (!current()) throw new CancelledError({ silent: true, revert: true });
      const value = await readExactLoanCurrent({ data: { id: loanId }, signal });
      if (!current()) throw new CancelledError({ silent: true, revert: true });
      if (
        value.id !== loanId ||
        value.locale !== locale ||
        (value.result.state === 'ready' && value.result.item.loan.id !== loanId)
      )
        return { state: 'unavailable' };
      if (value.sessionSubject !== subject) return { state: 'forbidden' };
      if (recorded && value.result.state === 'ready') {
        const { loan } = value.result.item;
        if (loan.copyId !== recorded.saved.loan.copyId || loan.revision < recorded.saved.loan.revision)
          return { state: 'unavailable' };
      }
      return value.result;
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const ready = query.isSuccess && query.data.state === 'ready' ? query.data : undefined;
  const guard = ready
    ? origin.accept(queryKey, (value) => (value as ExactLoanReadResult | undefined)?.state === 'ready', operations)
    : null;
  const readVersion = queryClient.getQueryState(queryKey)?.dataUpdateCount;
  useVisibleRead(recorded, recorded ? 0 : null, () => {
    if (origin.isCurrent()) void query.refetch({ cancelRefetch: false });
  });
  useLayoutEffect(() => {
    const trigger = refreshFocus.current;
    if (!trigger || query.isFetching) return;
    refreshFocus.current = null;
    const focus = document.activeElement;
    if (origin.isCurrent() && (focus === trigger || focus === document.body)) focusResult();
  }, [focusResult, origin, query.isFetching, readVersion]);
  function refresh(trigger: HTMLButtonElement) {
    if (!origin.isCurrent() || refreshFocus.current) return;
    refreshFocus.current = trigger;
    void query.refetch({ cancelRefetch: false });
  }

  if (query.data?.state === 'forbidden') return <p role="status">{m.library_loan_exact_forbidden()}</p>;
  if (query.data?.state === 'closed') return <p role="status">{m.library_loans_closed()}</p>;
  const awaiting = !!recorded && recorded.previous === ready?.item;
  const known = !!ready && !!guard && guard.isCurrent();
  const same = recorded && ready?.item.loan.revision === recorded.saved.loan.revision;
  return (
    <div className="group/loan space-y-4" aria-busy={query.isFetching}>
      {recorded && (
        <LoanReceipt recorded={recorded} item={known && invalidVersion !== readVersion ? ready.item : undefined} />
      )}
      {query.isPending || query.isFetching || awaiting ? <p role="status">{m.library_loan_exact_loading()}</p> : null}
      {known && !awaiting ? (
        <>
          {!same && (
            <div className="@container/loan border-y border-border py-5 group-has-[[data-slot=loan-command-form]]/loan:hidden">
              <div className="grid min-w-0 gap-4 @min-[34rem]/loan:grid-cols-2">
                {invalidVersion === readVersion ? (
                  <LoanReferences loan={ready.item.loan} />
                ) : (
                  <LoanIdentity exact item={ready.item} reviewed={guard.isCurrent('copy.get')} />
                )}
                <div className="min-w-0">
                  <LoanFacts loan={ready.item.loan} today={ready.boundary.today} />
                </div>
              </div>
            </div>
          )}
          {(!same || (ready.item.loan.state !== 'returned' && ready.item.loan.state !== 'voided')) && (
            <LoanControls
              key={readVersion}
              item={ready.item}
              cutoff={cutoff}
              onSaved={(receipt) => {
                onSaved();
                setRecorded(receipt);
              }}
              today={ready.boundary.today}
              originating={{ ...guard, viewer: subject }}
              disabled={query.isFetching}
              onInvalidHolding={() => setInvalidVersion(readVersion ?? null)}
              onRefresh={refresh}
              exactRefresh
              hasReceipt={!!same}
            />
          )}
        </>
      ) : !query.isPending && !query.isFetching && !awaiting ? (
        <div className="space-y-3">
          <p role="alert">{m.library_loans_unavailable()}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={(event) => refresh(event.currentTarget)}
          >
            {m.subject_view_retry()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
