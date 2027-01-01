import { advanceTrail, startTrail, type PageTrail, type PageMove } from '../search/visited-pages';
import type { Locale } from '../paraglide/runtime.js';
import { LibraryPageStatus, LibrarySignInLink } from './page-status';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useSession } from './application';
import { useLibraryWorkspaceAdmission } from './workspace/library-workspace-admission';
import { SessionRecoveryPage } from '../session';
import { personalRead } from '../session/reading-policy';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { RecordedLoan } from './loan-receipt';
import { LoansPage, type LoansOrigin } from './loans-page';
import { useManagementCurrentOrigin } from './management-current-origin';
import {
  loansAddress,
  loansFirstSearch,
  loansReadQuery,
  sameLoansAddress,
  type LoansAddress,
  type LoansQuery,
} from './loans-query';
import { readLoansCurrent, type LoansCurrentRead } from './loans-actions';
import { loansFilterCopy } from './loans-filter-copy';

const subscribe = () => () => {};
// Keep private coordinates in the admitted browser reader. History carries only a visit identifier.
type LoanVisit = { id: string; address: LoansAddress; trail: PageTrail };
const visits = new WeakMap<object, LoanVisit[]>();
const restarts = new WeakMap<object, { id: string; address: LoansAddress; receipt: RecordedLoan }>();
type LoanPages = { trail: PageTrail; stage: (target: string | undefined, move: PageMove) => string | undefined };
const closed: LoansOrigin = { isCurrent: () => false, headers: () => null };
const operations = ['copy.list', 'copy.get', 'copy.create', 'copy.update'] as const;

function matches(value: LoansCurrentRead | undefined, subject: string, address: LoansAddress) {
  return (
    value?.sessionSubject === subject &&
    !!value.requested &&
    sameLoansAddress(value.requested, address) &&
    value.page?.signedIn &&
    value.page.filter === address.filter &&
    value.page.direction === address.direction &&
    value.page.dueThrough === address.dueThrough &&
    (value.page.requestedCursor ?? null) === address.cursor
  );
}

export function LoansCurrent({
  initial,
  search,
  locale,
}: {
  initial: LoansCurrentRead;
  search: LoansQuery;
  locale: Locale;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = useSession();
  const navigate = useNavigate();
  const { value } = useLibraryWorkspaceAdmission(operations);
  const subject = hydrated ? value.subject : initial.sessionSubject;
  const allowed = !hydrated || value.allowed[0] === true;
  const address = useMemo(() => loansAddress(search, locale), [search, locale]);
  const origin = useManagementCurrentOrigin(subject, JSON.stringify(address), 'copy.list', hydrated, operations);
  const [scope, setScope] = useState({ id: origin.id, seed: true, hydrated });
  if (scope.id !== origin.id)
    setScope({ id: origin.id, seed: scope.seed && !scope.hydrated && !!subject && allowed, hydrated });
  else if (scope.hydrated !== hydrated) setScope({ ...scope, hydrated });
  const visitId = useLocation({ select: (location) => (location.state as { loanVisit?: string }).loanVisit });
  const reader = allowed ? value.observation : undefined;
  const visit =
    reader && visitId
      ? visits.get(reader)?.find((entry) => entry.id === visitId && sameLoansAddress(address, entry.address))
      : undefined;
  // A confirmed change invalidates every cursor. Hand its receipt to this one replacement only.
  const restart = reader && restarts.get(reader);
  const carried =
    restart && visitId === restart.id && sameLoansAddress(address, restart.address) ? restart.receipt : undefined;
  useEffect(() => {
    if (reader && restarts.get(reader) === restart) restarts.delete(reader);
  }, [origin.id]);
  const cursor = address.cursor ?? undefined;
  const trail = visit?.trail ?? startTrail(cursor);
  const pages: LoanPages = {
    trail,
    stage: (target, move) => {
      if (!origin.isCurrent() || !reader) return;
      const id = crypto.randomUUID();
      const next = {
        id,
        address: { ...address, cursor: target ?? null },
        trail: advanceTrail(trail, cursor, target, move),
      };
      visits.set(reader, [...(visits.get(reader) ?? []).slice(-8), next]);
      return id;
    },
  };
  const shown = useRef<string | null>(null);
  if (allowed) shown.current = origin.id;
  if (hydrated && (session.state === 'unknown' || session.state === 'unavailable'))
    return <SessionRecoveryPage pathname={`/${locale}/library/loans`} locale={locale} />;
  if (!subject || (!allowed && shown.current !== origin.id))
    return (
      <LibraryPageStatus locale={locale} title={m.library_loans_heading()}>
        {session.state === 'signed-out' ? (
          <LibrarySignInLink pathname={`/${locale}/library/loans`} />
        ) : (
          <p role="status">{allowed ? m.library_sort_preparing() : m.library_loans_forbidden()}</p>
        )}
      </LibraryPageStatus>
    );
  if (address.issue)
    return (
      <LibraryPageStatus locale={locale} title={m.library_loans_heading()}>
        <p role="alert">{loansFilterCopy(locale).invalid}</p>
        <Link
          to="/library/loans"
          search={loansFirstSearch(address)}
          className="text-primary underline underline-offset-4"
          onClick={(event) => {
            if (!origin.isCurrent()) event.preventDefault();
          }}
        >
          {m.library_collections_first_page()}
        </Link>
      </LibraryPageStatus>
    );
  return (
    <>
      {!allowed ? (
        <LibraryPageStatus locale={locale} title={m.library_loans_heading()}>
          <p role="status">{m.library_sort_preparing()}</p>
        </LibraryPageStatus>
      ) : null}
      <div hidden={!allowed}>
        <CurrentLoansRead
          pages={pages}
          key={origin.id}
          subject={subject}
          address={address}
          initial={initial}
          seed={scope.seed || !!carried}
          carried={carried}
          restart={async (receipt) => {
            if (!reader || !origin.isCurrent()) return;
            const id = crypto.randomUUID();
            restarts.set(reader, { id, receipt, address: { ...address, cursor: null } });
            await navigate({
              to: '/library/loans',
              search: loansFirstSearch(address),
              replace: true,
              resetScroll: false,
              state: (previous) => ({ ...previous, loanVisit: id }),
            });
          }}
          hydrated={hydrated}
          origin={origin}
        />
      </div>
    </>
  );
}

function CurrentLoansRead({
  pages,
  subject,
  address,
  initial,
  seed,
  carried,
  restart,
  hydrated,
  origin,
}: {
  subject: string;
  pages: LoanPages;
  address: LoansAddress;
  initial: LoansCurrentRead;
  seed: boolean;
  carried: RecordedLoan | undefined;
  restart: (receipt: RecordedLoan) => Promise<void>;
  hydrated: boolean;
  origin: ReturnType<typeof useManagementCurrentOrigin>;
}) {
  const [lifetime] = useState(() => crypto.randomUUID());
  const [initialData] = useState(() => (seed && matches(initial, subject, address) ? initial : undefined));
  const queryClient = useQueryClient();
  const input = loansReadQuery(address);
  const queryKey = useMemo(() => ['loans-current', subject, address, lifetime] as const, [subject, address, lifetime]);
  const query = useQuery({
    ...personalRead,
    queryKey,
    enabled: hydrated && personalRead.enabled,
    queryFn: async () => {
      const current = origin.capture();
      if (!current()) throw new CancelledError({ silent: true, revert: true });
      try {
        const value = await readLoansCurrent({ data: input });
        if (!current()) throw new CancelledError({ silent: true, revert: true });
        if (!matches(value, subject, address)) throw new Error('Unaccepted Loans read');
        return value;
      } catch (error) {
        if (!current()) throw new CancelledError({ silent: true, revert: true });
        throw error;
      }
    },
    initialData,
    // Even an unchanged loan page can accompany a newly available private copy read.
    structuralSharing: false,
    staleTime: Infinity,
    refetchOnMount: false,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [loader, setLoader] = useState(initial);
  if (loader !== initial) {
    setLoader(initial);
    if (!matches(initial, subject, address)) origin.rejectRead();
  }
  const previousLoader = useRef(initial);
  useEffect(() => {
    if (previousLoader.current === initial) return;
    previousLoader.current = initial;
    if (!origin.isCurrent()) return;
    if (matches(initial, subject, address)) queryClient.setQueryData(queryKey, initial);
    else void query.refetch();
  }, [address, initial, origin, query.refetch, queryClient, queryKey, subject]);
  const accepted = !query.isError && matches(query.data, subject, address) ? query.data : undefined;
  const page = accepted?.page;
  const guard = accepted
    ? origin.accept(queryKey, (value) => matches(value as LoansCurrentRead, subject, address), operations)
    : null;
  const operand: LoansOrigin | undefined = guard
    ? { viewer: subject, isCurrent: guard.isCurrent, headers: guard.headers }
    : undefined;
  if (!page || (hydrated && !guard))
    return (
      <LibraryPageStatus locale={address.locale} title={m.library_loans_heading()}>
        <p role="status">{query.isError || query.data ? m.error_message() : m.library_sort_preparing()}</p>
        {hydrated && !query.isFetching ? (
          <Button
            className="ui-control-sm"
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (origin.isCurrent()) void query.refetch();
            }}
          >
            {m.subject_view_retry()}
          </Button>
        ) : null}
      </LibraryPageStatus>
    );
  return (
    <LoansPage
      pages={pages}
      key={origin.id}
      page={page}
      address={address}
      originating={operand ?? closed}
      carried={carried}
      recheck={async (receipt, signal) => {
        if (!guard?.isCurrent('copy.list')) return;
        if (address.cursor) {
          await restart(receipt);
          return;
        }
        const value = await readLoansCurrent({ data: input, signal });
        if (!guard.isCurrent('copy.list')) return;
        if (!matches(value, subject, address))
          return { ...page, inventoryState: 'forbidden', boundary: null, items: [], next: null };
        return value.page;
      }}
      refreshing={query.isFetching}
      onRefresh={() => {
        if (origin.isCurrent()) void query.refetch();
      }}
    />
  );
}
