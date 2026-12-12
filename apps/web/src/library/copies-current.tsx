import { LibraryPageStatus, LibrarySignInLink } from './page-status';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { SessionRecoveryPage } from '../session';
import { useSession } from './application';
import { useLibraryWorkspaceAdmission } from './library-workspace-admission';
import { personalRead } from '../session/reading-policy';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { CopiesPage, type CopiesOrigin } from './copies-page';
import { CopiesAddressRecovery } from './copies-address-recovery';
import { copiesLocationSearch, matchesInventory, type CopiesQuery } from './copies-query';
import { useManagementCurrentOrigin } from './management-current-origin';
import { useCopiesWindows } from './copies-windows/use-copies-windows';
import {
  copiesAddress,
  sameCopiesAddress,
  readCopiesCurrent,
  readCopyDetailCurrent,
  readCopySubjectCurrent,
  type CopiesAddress,
  type CopiesCurrentRead,
} from './copies-actions';

const subscribe = () => () => {};
const closed: CopiesOrigin = {
  isCurrent: () => false,
  headers: () => null,
  readDetail: async () => ({ ok: false, reason: 'unavailable' }),
  readSubject: async () => ({ state: 'unavailable' }),
};
const operations = ['copy.list', 'copy.get', 'copy.create', 'copy.update', 'copy.delete'] as const;
function matches(value: CopiesCurrentRead | undefined, subject: string, address: CopiesAddress) {
  return (
    value?.sessionSubject === subject &&
    !!value.requested &&
    sameCopiesAddress(value.requested, address) &&
    value.page?.signedIn &&
    value.page.subjectId === address.subjectId &&
    (!value.page.selectedSubject ||
      (value.page.inventoryState !== 'forbidden' && value.page.selectedSubject.id === address.subjectId)) &&
    (value.page.kind ?? null) === address.kind &&
    (value.page.status ?? null) === address.status &&
    value.page.platformId === address.platformId &&
    value.page.location === address.location &&
    value.page.locationState === address.locationState &&
    (value.page.requestedCursor ?? null) === address.cursor &&
    value.page.copies.every((copy) => matchesInventory(copy, address)) &&
    (!address.subjectId || value.page.copies.every((copy) => !copy.subject || copy.subject.id === address.subjectId))
  );
}

export function CopiesCurrent({
  initial,
  search,
  locale,
  failure,
}: {
  initial: CopiesCurrentRead;
  search: CopiesQuery;
  locale: Locale;
  failure?: string | undefined;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = useSession();
  const { value } = useLibraryWorkspaceAdmission(operations);
  const subject = hydrated ? value.subject : initial.sessionSubject;
  const sessionReady = session.state === 'signed-in' && !!session.subject;
  const allowed = !hydrated || (value.allowed[0] === true && sessionReady);
  const address = useMemo(() => copiesAddress(search, locale), [search, locale]);
  const origin = useManagementCurrentOrigin(subject, JSON.stringify(address), 'copy.list', hydrated, operations);
  const windows = useCopiesWindows({
    address,
    reader: origin.id,
    viewer: value.viewer,
    active: hydrated && allowed && sessionReady && !address.issue && origin.isCurrent(),
  });
  const [scope, setScope] = useState({ id: origin.id, seed: true, hydrated });
  const shown = useRef<string | null>(null);
  if (scope.id !== origin.id)
    setScope({ id: origin.id, seed: scope.seed && !scope.hydrated && !!subject && allowed, hydrated });
  else if (scope.hydrated !== hydrated) setScope({ ...scope, hydrated });
  if (allowed) shown.current = origin.id;
  if (hydrated && (session.state === 'unknown' || session.state === 'unavailable'))
    return <SessionRecoveryPage pathname={`/${locale}/library/copies`} locale={locale} />;
  if (!subject || (!allowed && shown.current !== origin.id))
    return (
      <LibraryPageStatus locale={locale} title={m.library_copy_heading()}>
        {session.state === 'signed-out' ? (
          <LibrarySignInLink pathname={`/${locale}/library/copies`} />
        ) : (
          <p role="status">{allowed ? m.library_sort_preparing() : m.library_copy_inventory_forbidden()}</p>
        )}
      </LibraryPageStatus>
    );
  if (address.issue)
    return <CopiesAddressRecovery key={origin.id} address={address} current={() => origin.isCurrent()} />;
  return (
    <>
      {!allowed ? (
        <LibraryPageStatus locale={locale} title={m.library_copy_heading()}>
          <p role="status">{m.library_sort_preparing()}</p>
        </LibraryPageStatus>
      ) : null}
      <div hidden={!allowed}>
        <CurrentCopiesRead
          key={origin.id}
          subject={subject}
          address={address}
          initial={initial}
          seed={scope.seed}
          hydrated={hydrated}
          origin={origin}
          windows={windows}
          failure={failure}
        />
      </div>
    </>
  );
}

function CurrentCopiesRead({
  subject,
  address,
  initial,
  seed,
  hydrated,
  origin,
  windows,
  failure,
}: {
  subject: string;
  address: CopiesAddress;
  initial: CopiesCurrentRead;
  seed: boolean;
  hydrated: boolean;
  origin: ReturnType<typeof useManagementCurrentOrigin>;
  windows: ReturnType<typeof useCopiesWindows>;
  failure?: string | undefined;
}) {
  const [lifetime] = useState(() => crypto.randomUUID());
  const [initialData] = useState(() => (seed && matches(initial, subject, address) ? initial : undefined));
  const queryClient = useQueryClient();
  const input = {
    subjectId: address.subjectId ?? undefined,
    kind: address.kind ?? undefined,
    status: address.status ?? undefined,
    ...copiesLocationSearch(address),
    cursor: address.cursor ?? undefined,
  };
  const queryKey = useMemo(() => ['copies-current', subject, address, lifetime] as const, [subject, address, lifetime]);
  const query = useQuery({
    ...personalRead,
    queryKey,
    enabled: hydrated && personalRead.enabled,
    queryFn: async () => {
      const current = origin.capture();
      if (!current()) throw new CancelledError({ silent: true, revert: true });
      try {
        const value = await readCopiesCurrent({ data: input });
        if (!current()) throw new CancelledError({ silent: true, revert: true });
        if (!matches(value, subject, address)) throw new Error('Unaccepted Copies read');
        return value;
      } catch (error) {
        if (!current()) throw new CancelledError({ silent: true, revert: true });
        throw error;
      }
    },
    initialData,
    // The loader already performed the bounded read; retry remains explicit.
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
  // Page provenance comes from the admitted envelope, never from rows or the next cursor.
  const page = useMemo(
    () => (accepted ? { ...accepted.page, requestedCursor: accepted.requested.cursor } : undefined),
    [accepted],
  );
  const guard = accepted
    ? origin.accept(queryKey, (value) => matches(value as CopiesCurrentRead, subject, address), operations)
    : null;
  useLayoutEffect(() => {
    if (page && guard) windows.admit(page, () => guard.isCurrent('copy.list'));
  }, [page, guard, windows.admit]);
  const operand: CopiesOrigin | undefined = guard
    ? {
        viewer: subject,
        isCurrent: guard.isCurrent,
        headers: guard.headers,
        readDetail: async (id) => {
          if (!guard.isCurrent('copy.get')) return { ok: false, reason: 'unavailable' };
          const value = await readCopyDetailCurrent({ data: { ...input, id } });
          if (!guard.isCurrent('copy.get')) return { ok: false, reason: 'unavailable' };
          if (
            value.sessionSubject !== subject ||
            !sameCopiesAddress(value.requested, address) ||
            value.id !== id ||
            (value.result.ok &&
              (value.result.copy.id !== id ||
                (address.subjectId && value.result.copy.subject && value.result.copy.subject.id !== address.subjectId)))
          ) {
            return { ok: false, reason: 'unavailable' };
          }
          return value.result;
        },
        readSubject: async (id) => {
          if (!guard.isCurrent('copy.create')) return { state: 'unavailable' };
          const value = await readCopySubjectCurrent({ data: { ...input, id } });
          if (!guard.isCurrent('copy.create')) return { state: 'unavailable' };
          if (
            value.sessionSubject !== subject ||
            !sameCopiesAddress(value.requested, address) ||
            value.id !== id ||
            (value.result.state === 'ready' && value.result.subject.id !== id)
          ) {
            return { state: 'unavailable' };
          }
          return value.result;
        },
      }
    : undefined;
  // Server HTML keeps the existing no-JS form; browser authority comes only from the cache guard.
  if (!page || (hydrated && !guard))
    return (
      <LibraryPageStatus locale={address.locale} title={m.library_copy_heading()}>
        <p role="status">{query.isError || query.data ? m.error_message() : m.library_sort_preparing()}</p>
        {hydrated && !query.isFetching ? (
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]"
            onClick={() => {
              if (origin.isCurrent()) void query.refetch();
            }}
          >
            {windows.pending ? m.library_window_retry() : m.subject_view_retry()}
          </Button>
        ) : null}
      </LibraryPageStatus>
    );
  return (
    <CopiesPage
      key={origin.id}
      page={page}
      failure={failure}
      originating={operand ?? closed}
      windows={windows}
      onRetryInventory={() => {
        if (origin.isCurrent()) void query.refetch();
      }}
    />
  );
}
