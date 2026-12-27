import { FollowingDirectoryLinks } from './following-kind-navigation/directory';
import { ResultEmptyState } from '../search/result-empty-state';
import { followingKindLabel } from './following-kind-navigation/labels';
import type { FollowingKind } from './following-kind-navigation/address';
import {
  acceptFollowingWindow,
  emptyFollowingWindowHistory,
  reconcileFollowingAddress,
  reconcileFollowingAuthority,
  reconcileFollowingIdentity,
  sameFollowingWindow,
  seedFollowingWindow,
  stageFollowingWindow,
  type FollowingMovement,
  type FollowingWindow,
  type FollowingWindowHistory,
} from './following-kind-navigation/window-history';
import { LibraryPageStatus, LibrarySignInLink } from './page-status';
import { Exposure, useOperation, useOperationAdmission } from '../kernel/exposure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import type { MineFollowingPage } from './mine-following';
import { FollowTargetControl } from './follow-target-control';
import { personalRead } from '../session/reading-policy';
import {
  assertHistoryCurrent,
  useHistoryAddress,
  useHistoryCurrentOrigin,
  useHistoryReadOrigin,
  type HistoryOrigin,
} from './activity/history-current-origin';
import { readMineFollowingForViewer, type MineFollowingRead } from './mine-following-actions';
import { PERSONAL_DIRECTORY_CURSOR_LIMITS, personalDirectoryAddress } from './personal-directory-address';
import type { FollowState } from './follow-records';

import { FollowingPageTools } from './following-reading/page-view';
import { displayedFollows, originalPageView, prepareFollowing } from './following-reading/presentation';
import { useFollowingSelection } from './following-reading/current-selection';
import { FollowingInspection, type FollowingRealmReader } from './following-reading/inspection';
import { useFollowingReturn } from './following-reading/return';
import {
  clearFollowingReturn,
  followingListHref,
  followingReturnFrontier,
  followingReturnMatchesWindow,
  followingReturnTrigger,
  readFollowingReturn,
} from './following-reading/return-context';
import { FollowingReadingRow } from './following-reading/row';
import { NamedRealmLists } from './following-reading/named-realm-lists';
import { MixedRealmDesk } from './following-reading/mixed-desk';
import { SubjectChangesDesk } from './following-reading/subject-changes-desk';
import { FollowingWorkspace } from './following-reading/workspace';
import { createFollowIntent, type FollowIntentOwner } from './mine-following-intent';

type ReviewFollow = (targetId: string) => Promise<FollowState | null>;
type ReturnFocus = { targetId: string; admission: string };
type FollowingWindowIdentity = { source: object; subject: string; locale: string; authorityEpoch: number };
type FollowingWindowNavigation = {
  previous: FollowingWindow | null;
  busy: boolean;
  unsettledRemoval: boolean;
  focusId?: number;
  move: (target: FollowingWindow, movement: FollowingMovement, keyboard: boolean) => boolean;
  removalChanged: (targetId: string, unsettled: boolean) => void;
};
type FollowingDirectKindMovement = {
  from: FollowingWindow;
  fromVisit: number;
  target: FollowingWindow;
  targetVisit?: number;
  id: number;
  keyboard: boolean;
  subject: string;
  locale: string;
  authorityEpoch: number;
};

const retiredPage: MineFollowingPage = { signedIn: false, follows: [], next: null };

const followingOperations = ['follow.list'] as const;
const followingReadingOperations = ['follow.list', 'collection.get'] as const;

export const mineFollowingQuery = (
  subject: string,
  cursor: string | null,
  locale: string,
  origin?: HistoryOrigin & { key: string },
  kind: FollowingKind = 'all',
) =>
  queryOptions({
    ...personalRead,
    queryKey: ['mine-following', subject, 'follow.list', true, cursor, locale, kind, ...(origin ? [origin.key] : [])],
    queryFn: async ({ signal }) => {
      const current = origin?.isCurrent ?? (() => true);
      assertHistoryCurrent(current, signal);
      try {
        const result = await readMineFollowingForViewer({ data: { cursor: cursor ?? undefined, kind } });
        assertHistoryCurrent(current, signal);
        return result;
      } catch (error) {
        assertHistoryCurrent(current, signal);
        throw error;
      }
    },
    gcTime: 0,
    structuralSharing: false,
    staleTime: Infinity,
    refetchOnMount: true,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

function matches(
  read: MineFollowingRead,
  subject: string,
  cursor: string | null,
  locale: string,
  kind: FollowingKind = 'all',
): boolean {
  return (
    read.page.signedIn &&
    !read.page.addressInvalid &&
    read.subject === subject &&
    read.cursor === cursor &&
    read.locale === locale &&
    (read.kind ?? 'all') === kind
  );
}

/** Retained router data is a candidate, never authority for the browser's current viewer. */
export function CurrentViewerMineFollowingPage({
  initial,
  cursor,
  kind = 'all',
  invalidAddress = false,
}: {
  initial: MineFollowingRead | null;
  cursor?: string | undefined;
  invalidAddress?: boolean;
  kind?: FollowingKind;
}) {
  const admission = useOperationAdmission('follow.list');
  const locale = getLocale();
  const requestedAddress = personalDirectoryAddress(cursor, PERSONAL_DIRECTORY_CURSOR_LIMITS.following);
  const addressInvalid = invalidAddress || !requestedAddress.valid;
  const address = useHistoryAddress(null, requestedAddress.cursor ?? undefined, locale);
  const originAddress = JSON.stringify([address.key, kind, addressInvalid]);
  const origin = useHistoryCurrentOrigin(
    originAddress,
    followingOperations,
    initial?.page.signedIn ? initial.subject : null,
  );
  const current = () => address.isCurrent() && origin.current(0);
  const options = mineFollowingQuery(
    origin.subject ?? '',
    address.cursor,
    locale,
    {
      lifetime: origin.boundary.lifetime,
      key: origin.lifetime(0),
      isCurrent: current,
    },
    kind,
  );
  const read = useQuery(
    {
      ...options,
      enabled:
        personalRead.enabled &&
        !addressInvalid &&
        origin.hydrated &&
        !!origin.subject &&
        origin.allowed[0] === true &&
        address.isCurrent(),
      ...(initial &&
      !addressInvalid &&
      origin.seed &&
      origin.subject &&
      matches(initial, origin.subject, address.cursor, locale, kind)
        ? initial.documentPreview
          ? { placeholderData: () => (origin.hydrated ? undefined : initial) }
          : { initialData: initial }
        : {}),
    },
    origin.client,
  );
  const readCurrent = useHistoryReadOrigin(
    origin.client,
    options.queryKey,
    (value) =>
      !!value && !!origin.subject && matches(value as MineFollowingRead, origin.subject, address.cursor, locale, kind),
  );
  const page =
    !addressInvalid &&
    read.data &&
    origin.subject &&
    origin.retained[0] === true &&
    address.isCurrent() &&
    matches(read.data, origin.subject, address.cursor, locale, kind)
      ? read.data.page
      : retiredPage;
  const rowOriginCurrent = useRef<() => boolean>(() => false);
  rowOriginCurrent.current = () => current() && readCurrent();
  const rowOrigin: HistoryOrigin = {
    lifetime: origin.boundary.lifetime,
    isCurrent: () => rowOriginCurrent.current(),
  };
  const retryState = origin.client.getQueryState(options.queryKey);
  const status =
    !addressInvalid && origin.subject && origin.allowed[0] === true && (read.isError || !page.signedIn)
      ? read.isError || read.data
        ? 'unavailable'
        : 'preparing'
      : undefined;
  const [, setNavigationRevision] = useState(0);
  const navigation = useRef<FollowingWindowHistory>(emptyFollowingWindowHistory());
  const sourceTokens = useRef(new WeakMap<object, object>()).current;
  const authorityEpoch = origin.epoch(0)!;
  const nextMovementId = useRef(0);
  const unsettledRemovals = useRef(new Set<string>());
  const directKindMovement = useRef<FollowingDirectKindMovement | null>(null);
  const routeVisit = useRef({ key: address.key, id: 0 });
  if (routeVisit.current.key !== address.key) routeVisit.current = { key: address.key, id: routeVisit.current.id + 1 };
  const addressVisit = routeVisit.current.id;
  const coordinate: FollowingWindow = { cursor: address.cursor, kind };
  const sourceIdentity = (value: MineFollowingRead): FollowingWindowIdentity => {
    let source = sourceTokens.get(value);
    if (!source) {
      source = {};
      sourceTokens.set(value, source);
    }
    return { source, subject: value.subject!, locale, authorityEpoch };
  };
  const candidate =
    !addressInvalid &&
    !!origin.subject &&
    read.data &&
    !read.data.page.forbidden &&
    !read.data.page.kindUnavailable &&
    matches(read.data, origin.subject, address.cursor, locale, kind)
      ? sourceIdentity(read.data)
      : null;
  let currentNavigation = navigation.current;
  if (!origin.subject || !origin.allowed[0]) {
    directKindMovement.current = null;
    currentNavigation = emptyFollowingWindowHistory();
    unsettledRemovals.current.clear();
  } else {
    currentNavigation = reconcileFollowingAuthority(currentNavigation, origin.subject, locale, authorityEpoch);
    let direct = directKindMovement.current;
    if (
      addressInvalid ||
      read.data?.page.forbidden ||
      read.data?.page.kindUnavailable ||
      read.data?.page.addressInvalid ||
      (direct &&
        (direct.subject !== origin.subject || direct.locale !== locale || direct.authorityEpoch !== authorityEpoch))
    ) {
      direct = null;
    } else if (direct) {
      if (sameFollowingWindow(coordinate, direct.target)) {
        if (direct.targetVisit === addressVisit) {
          // Keep the exact staged kind visit while its reader retries.
        } else if (direct.targetVisit === undefined && addressVisit !== direct.fromVisit) {
          direct = { ...direct, targetVisit: addressVisit };
        } else direct = null;
      } else if (!sameFollowingWindow(coordinate, direct.from) || addressVisit !== direct.fromVisit) direct = null;
    }
    directKindMovement.current = direct;
    if (!direct) {
      currentNavigation = addressInvalid
        ? emptyFollowingWindowHistory()
        : reconcileFollowingAddress(currentNavigation, coordinate, addressVisit);
      if (candidate) currentNavigation = reconcileFollowingIdentity(currentNavigation, coordinate, candidate);
    }
    if (read.data?.page.forbidden || read.data?.page.kindUnavailable || read.data?.page.addressInvalid) {
      directKindMovement.current = null;
      currentNavigation = emptyFollowingWindowHistory();
    }
  }
  if (currentNavigation !== navigation.current) navigation.current = currentNavigation;
  const currentIdentity = useRef<() => FollowingWindowIdentity | null>(() => null);
  currentIdentity.current = () => {
    if (
      directKindMovement.current ||
      !candidate ||
      addressInvalid ||
      !address.isCurrent() ||
      !origin.current(0) ||
      !readCurrent() ||
      origin.client.getQueryData(options.queryKey) !== read.data
    )
      return null;
    return candidate;
  };
  useLayoutEffect(() => {
    if (
      !candidate ||
      addressInvalid ||
      !address.isCurrent() ||
      !origin.current(0) ||
      !readCurrent() ||
      origin.client.getQueryData(options.queryKey) !== read.data
    )
      return;
    const direct = directKindMovement.current;
    const directTarget = direct && sameFollowingWindow(coordinate, direct.target);
    const seeded = directTarget
      ? seedFollowingWindow(emptyFollowingWindowHistory(), coordinate, addressVisit, candidate)
      : navigation.current.staged
        ? acceptFollowingWindow(navigation.current, coordinate, addressVisit, candidate)
        : seedFollowingWindow(navigation.current, coordinate, addressVisit, candidate);
    const admitted =
      directTarget && direct.keyboard && seeded.current
        ? { ...seeded, current: { ...seeded.current, focusId: direct.id } }
        : seeded;
    if (direct && sameFollowingWindow(coordinate, direct.target)) directKindMovement.current = null;
    if (admitted !== navigation.current) {
      navigation.current = admitted;
      setNavigationRevision((revision) => revision + 1);
    }
  });
  const move = (target: FollowingWindow, movement: FollowingMovement, keyboard: boolean) => {
    if (page.forbidden || unsettledRemovals.current.size || navigation.current.staged || directKindMovement.current)
      return false;
    const identity = currentIdentity.current();
    if (!identity) {
      if (
        movement !== 'kind' ||
        target.kind === coordinate.kind ||
        !origin.subject ||
        !origin.allowed[0] ||
        !address.isCurrent() ||
        !origin.current(0)
      )
        return false;
      directKindMovement.current = {
        from: coordinate,
        fromVisit: addressVisit,
        target,
        id: ++nextMovementId.current,
        keyboard,
        subject: origin.subject,
        locale,
        authorityEpoch,
      };
      setNavigationRevision((revision) => revision + 1);
      return true;
    }
    const staged = stageFollowingWindow(navigation.current, {
      from: coordinate,
      addressVisit,
      target,
      movement,
      identity,
      id: ++nextMovementId.current,
      keyboard,
    });
    if (!staged) return false;
    navigation.current = staged;
    setNavigationRevision((revision) => revision + 1);
    if (sameFollowingWindow(target, coordinate)) void read.refetch();
    return true;
  };
  const removalChanged = (targetId: string, unsettled: boolean) => {
    if (unsettled) unsettledRemovals.current.add(targetId);
    else unsettledRemovals.current.delete(targetId);
    setNavigationRevision((revision) => revision + 1);
  };
  const windowNavigation: FollowingWindowNavigation = {
    previous: currentNavigation.previous.at(-1) ?? null,
    busy: currentNavigation.staged !== null || directKindMovement.current !== null,
    unsettledRemoval: unsettledRemovals.current.size > 0,
    ...(currentNavigation.current?.focusId !== undefined ? { focusId: currentNavigation.current.focusId } : {}),
    move,
    removalChanged,
  };
  if (origin.hydrated && origin.session.state === 'signed-out')
    return (
      <LibraryPageStatus locale={locale} title={m.library_following_heading()}>
        <LibrarySignInLink pathname={`/${locale}/library/following`} />
      </LibraryPageStatus>
    );
  const suspended = origin.hydrated && !origin.allowed[0];
  const unavailable = origin.session.state === 'unavailable' || admission === 'unavailable';
  const directory = (
    <div hidden={suspended}>
      <MineFollowingPageView
        page={page}
        kind={kind}
        cursor={address.cursor}
        invalidAddress={addressInvalid}
        origin={rowOrigin}
        status={status}
        onRefresh={() => {
          if (current()) void read.refetch();
        }}
        navigation={windowNavigation}
        refreshCurrent={current}
        onReview={async (targetId) => {
          if (addressInvalid || !current() || !readCurrent()) return null;
          const result = await read.refetch();
          if (
            !current() ||
            result.isError ||
            !result.data ||
            !origin.subject ||
            !matches(result.data, origin.subject, address.cursor, locale, kind) ||
            origin.client.getQueryState(options.queryKey)?.status !== 'success' ||
            origin.client.getQueryData(options.queryKey) !== result.data
          )
            return null;
          // Absence on a bounded page is not proof that the owner has no edge.
          return result.data.page.follows.some((follow) => follow.targetId === targetId && follow.state === 'following')
            ? { state: 'ready', following: true }
            : null;
        }}
        onRetry={
          status === 'unavailable'
            ? () => {
                if (current() && origin.client.getQueryState(options.queryKey) === retryState) void read.refetch();
              }
            : undefined
        }
      />
    </div>
  );
  return (
    <>
      {suspended ? (
        <LibraryPageStatus locale={locale} title={m.library_following_heading()}>
          <p role="status">
            {unavailable
              ? m.library_follow_unavailable()
              : admission === 'denied'
                ? m.public_account_denied()
                : m.library_follow_loading()}
          </p>
          {unavailable ? (
            <a
              href={followingListHref(locale, address.cursor, kind) ?? `/${locale}/library/following`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m.library_follow_retry()}
            </a>
          ) : null}
        </LibraryPageStatus>
      ) : null}
      {directory}
    </>
  );
}

export function MineFollowingPageView({
  page,
  cursor,
  kind = 'all',
  invalidAddress = false,
  origin,
  status,
  onRetry,
  onReview,
  onRefresh,
  refreshCurrent,
  readRealm,
  navigation,
}: {
  page: MineFollowingPage;
  cursor?: string | null | undefined;
  invalidAddress?: boolean;
  kind?: FollowingKind;
  origin?: HistoryOrigin;
  status?: 'unavailable' | 'preparing' | undefined;
  onRetry?: (() => void) | undefined;
  onReview?: ReviewFollow | undefined;
  onRefresh?: (() => void) | undefined;
  refreshCurrent?: (() => boolean) | undefined;
  readRealm?: FollowingRealmReader | undefined;
  navigation?: FollowingWindowNavigation | undefined;
}) {
  const intentOwners = useRef<{
    lifetime: HistoryOrigin['lifetime'] | undefined;
    byTarget: Map<string, FollowIntentOwner>;
  } | null>(null);
  if (!intentOwners.current || intentOwners.current.lifetime !== origin?.lifetime)
    intentOwners.current = { lifetime: origin?.lifetime, byTarget: new Map() };
  const intentOwnerFor = (targetId: string) => {
    let owner = intentOwners.current!.byTarget.get(targetId);
    if (!owner) {
      owner = createFollowIntent();
      intentOwners.current!.byTarget.set(targetId, owner);
    }
    return owner;
  };
  const requestedAddress = personalDirectoryAddress(cursor ?? undefined, PERSONAL_DIRECTORY_CURSOR_LIMITS.following);
  const addressRejected = invalidAddress || page.addressInvalid || page.kindUnavailable || !requestedAddress.valid;
  const requestedCursor = requestedAddress.cursor;
  // The refreshed page can replace every row, including the temporarily focused Inspect button.
  const returnFocus = useRef<ReturnFocus | null>(null);
  // This key tracks follow-command identity. Replaced summaries or Community advice retire reading
  // through page-object identity while the existing FollowTargetControl keeps its uncertain intent.
  const lifetime = JSON.stringify({
    kind,
    signedIn: page.signedIn,
    next: page.next,
    addressInvalid: page.addressInvalid,
    cursorReset: page.cursorReset,
    cursor: requestedCursor,
    follows: page.follows.map(
      ({ idempotencyKey: _key, target: _target, destination: _destination, actions: _actions, ...intent }) => intent,
    ),
  });
  const ref = useRef({
    key: lifetime,
    id: crypto.randomUUID(),
    parent: origin?.lifetime,
    active: true,
    mounted: false,
  });
  if (ref.current.key !== lifetime || ref.current.parent !== origin?.lifetime) {
    if (ref.current.parent !== origin?.lifetime) returnFocus.current = null;
    ref.current.active = false;
    ref.current = { key: lifetime, id: crypto.randomUUID(), parent: origin?.lifetime, active: true, mounted: false };
  }
  const row = ref.current;
  useLayoutEffect(() => {
    if (row.active) row.mounted = true;
    return () => {
      row.mounted = false;
    };
  }, [row]);
  const originating = {
    lifetime: row,
    isCurrent: () => row.active && row.mounted && (origin?.isCurrent() ?? true),
  };
  return (
    <MineFollowingPageState
      key={row.id}
      page={page}
      kind={kind}
      cursor={requestedCursor}
      addressRejected={addressRejected}
      origin={originating}
      returnFocus={returnFocus}
      status={status}
      onRetry={onRetry}
      onReview={onReview}
      onRefresh={onRefresh}
      refreshCurrent={refreshCurrent}
      readRealm={readRealm}
      navigation={navigation}
      intentOwnerFor={intentOwnerFor}
    />
  );
}

function MineFollowingPageState({
  page,
  kind,
  cursor,
  addressRejected,
  origin,
  returnFocus,
  status,
  onRetry,
  onReview,
  onRefresh,
  refreshCurrent,
  readRealm,
  navigation,
  intentOwnerFor,
}: {
  page: MineFollowingPage;
  cursor: string | null;
  kind: FollowingKind;
  addressRejected: boolean;
  origin: HistoryOrigin;
  returnFocus: { current: ReturnFocus | null };
  status?: 'unavailable' | 'preparing' | undefined;
  onRetry?: (() => void) | undefined;
  onReview?: ReviewFollow | undefined;
  onRefresh?: (() => void) | undefined;
  refreshCurrent?: (() => boolean) | undefined;
  readRealm?: FollowingRealmReader | undefined;
  navigation?: FollowingWindowNavigation | undefined;
  intentOwnerFor: (targetId: string) => FollowIntentOwner;
}) {
  const canUnfollow = useOperation('follow.delete');
  const canReadCollection = useOperation('collection.get');
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [refollowed, setRefollowed] = useState<ReadonlySet<string>>(() => new Set());
  const removed = removedIds.size > 0;
  const focusAfterRefollow = useRef<string | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const article = useRef<HTMLElement>(null);

  const locale = getLocale();
  // Preserve the window and unrelated row commands. Following again creates an explicit edge.
  const prepared = useMemo(
    () =>
      prepareFollowing(
        refollowed.size
          ? {
              ...page,
              follows: page.follows.map((row) =>
                refollowed.has(row.targetId) ? { ...row, reason: 'explicit' as const } : row,
              ),
            }
          : page,
        locale,
        kind,
      ),
    [page, locale, refollowed, kind],
  );
  const active = useMemo(
    () => prepared.rows.filter((row) => !removedIds.has(row.follow.targetId)),
    [prepared, removedIds],
  );
  useLayoutEffect(() => {
    const id = focusAfterRefollow.current;
    focusAfterRefollow.current = null;
    if (id && document.activeElement === document.body) followingReturnTrigger(article.current, id)?.focus();
  }, [removedIds]);
  const [missingReturn, setMissingReturn] = useState<string | null>(null);
  const [pageView, setPageView] = useState(originalPageView);
  const visible = useMemo(() => displayedFollows(prepared.rows, pageView, locale), [prepared, pageView, locale]);
  const displayed = visible.filter((row) => !removedIds.has(row.follow.targetId));
  const readingOrigin = useHistoryCurrentOrigin(
    JSON.stringify([locale, cursor, canReadCollection]),
    followingReadingOperations,
    null,
    origin,
  );
  const reading = useFollowingSelection(page, locale, {
    lifetime: readingOrigin.boundary.lifetime,
    isCurrent: () =>
      readingOrigin.current(0) &&
      (!canReadCollection || readingOrigin.current(1)) &&
      origin.isCurrent() &&
      getLocale() === locale &&
      !status &&
      !page.forbidden &&
      !addressRejected,
  });
  const admission = JSON.stringify([
    locale,
    cursor,
    kind,
    readingOrigin.admissionKey(0),
    readingOrigin.admissionKey(1),
  ]);
  const { session, subject } = readingOrigin;
  // A fresh FULL response, even with the same destinations, must retire any previously disclosed history.
  const changesVisit = useMemo(() => crypto.randomUUID(), [active, admission, session.csrfToken]);
  const matchingReturn = () => {
    if (!readingOrigin.subject || !origin.isCurrent()) return null;
    const frontier = readFollowingReturn(locale, readingOrigin.subject);
    return frontier && followingReturnMatchesWindow(frontier, cursor, kind) ? frontier : null;
  };
  const restoreFollowingFrontier = () => {
    const frontier = matchingReturn();
    if (!frontier) return reading.restoreFocus();
    const trigger = followingReturnTrigger(article.current, frontier.targetId);
    // Only the fresh list can tell us whether a missing row has moved off this page.
    if (!trigger) return;
    clearFollowingReturn();
    trigger.focus();
    if (document.activeElement === trigger) returnFocus.current = { targetId: frontier.targetId, admission };
  };
  useFollowingReturn(
    reading.returnCurrent,
    () => {
      setPageView(originalPageView);
      reading.suspend();
    },
    onRefresh,
    restoreFollowingFrontier,
  );
  // The parent visit becomes current in its layout effect, after a newly keyed list mounts.
  useEffect(() => {
    if (returnFocus.current && (returnFocus.current.admission !== admission || addressRejected))
      returnFocus.current = null;
    if (reading.suspended || !page.signedIn || !reading.current()) return;
    const pending = returnFocus.current;
    returnFocus.current = null;
    const frontier = matchingReturn();
    if (frontier) clearFollowingReturn();
    const targetId = frontier?.targetId ?? pending?.targetId;
    if (!targetId || page.cursorReset) return;
    const trigger = followingReturnTrigger(article.current, targetId);
    // The shell can focus the persistent main region before the returning list has loaded.
    const active = document.activeElement;
    if (!trigger) {
      if (!prepared.byId.has(targetId)) {
        setMissingReturn(changesVisit);
        if (active === document.body || active === article.current?.closest('main#main-content'))
          listHeading.current?.focus();
      }
      return;
    }
    if (active === document.body || active === trigger.closest('main#main-content')) {
      trigger.focus({ preventScroll: true });
      // Browser scroll restoration runs after popstate and can leave the control under the bottom bar.
      window.requestAnimationFrame(() => {
        if (document.activeElement === trigger) trigger.scrollIntoView?.({ block: 'center' });
      });
    }
  }, [page, admission, addressRejected, reading.suspended, status, returnFocus]);
  useEffect(() => {
    if (!reading.suspended && !returnFocus.current) return;
    const cancel = () => {
      returnFocus.current = null;
    };
    document.addEventListener('focusin', cancel);
    return () => document.removeEventListener('focusin', cancel);
  }, [reading.suspended, returnFocus, page]);
  const focusedMovement = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (navigation?.focusId === undefined || focusedMovement.current === navigation.focusId || !origin.isCurrent())
      return;
    focusedMovement.current = navigation.focusId;
    const active = document.activeElement;
    if (active === document.body || active === article.current?.closest('main#main-content'))
      listHeading.current?.focus();
  }, [navigation?.focusId]);
  const restart = !addressRejected && (!!cursor || !!page.cursorReset || removed);
  const firstPageEmpty = !restart && !page.next;
  const nextAddress =
    page.next === null ? null : personalDirectoryAddress(page.next, PERSONAL_DIRECTORY_CURSOR_LIMITS.following);
  const nextCursor = nextAddress?.valid ? nextAddress.cursor : null;
  const nextUnavailable = page.next !== null && !nextAddress?.valid;
  const navigationDisabled = !!navigation?.busy || !!navigation?.unsettledRemoval;
  const kindChangeDisabled = page.forbidden || navigationDisabled;
  const navigate = (
    event: ReactMouseEvent<HTMLAnchorElement>,
    target: FollowingWindow,
    movement: FollowingMovement,
  ) => {
    if (
      !navigation ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!navigation.move(target, movement, event.detail === 0)) event.preventDefault();
    else reading.close(false);
  };

  const refreshAction =
    !addressRejected && page.signedIn && onRefresh
      ? () => {
          if (refreshCurrent ? !refreshCurrent() : page.forbidden ? !origin.isCurrent() : !reading.returnCurrent())
            return;
          reading.close(false);
          onRefresh();
        }
      : undefined;
  const windowStatus = (
    <>
      {!addressRejected && page.forbidden ? <p role="status">{m.public_account_denied()}</p> : null}
      {navigation?.unsettledRemoval ? <p role="status">{m.following_navigation_recover_removal()}</p> : null}
      {!addressRejected && status ? (
        <div className="space-y-3">
          <p role="status">{status === 'preparing' ? m.library_follow_loading() : m.library_follow_unavailable()}</p>
          {onRetry ? (
            <Button className="ui-control" variant="outline" onClick={onRetry}>
              {m.library_follow_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {addressRejected ? (
        <div className="space-y-3">
          <p role="alert">
            {page.kindUnavailable ? m.following_kind_unavailable() : m.library_directory_address_invalid()}
          </p>
          <a href={`/${getLocale()}/library/following`} className={buttonVariants({ variant: 'outline' })}>
            {m.library_directory_address_first_page()}
          </a>
        </div>
      ) : null}
      {!addressRejected && !page.forbidden && page.signedIn && page.cursorReset ? (
        <p role="status">{m.library_collections_cursor_reset()}</p>
      ) : null}
      {reading.suspended ? <p role="status">{m.following_reading_return_preparing()}</p> : null}
      {missingReturn === changesVisit && !reading.suspended && !status && !addressRejected && !page.forbidden ? (
        <p role="status">{m.following_reading_return_missing()}</p>
      ) : null}
      {nextUnavailable && !addressRejected && !page.forbidden ? (
        <p role="status">{m.following_navigation_unavailable()}</p>
      ) : null}
      {kind === 'realm' &&
      page.signedIn &&
      !addressRejected &&
      !page.forbidden &&
      !page.cursorReset &&
      !status &&
      !navigationDisabled &&
      !reading.suspended &&
      readingOrigin.hydrated &&
      readingOrigin.authoritative &&
      readingOrigin.allowed[0] &&
      subject &&
      session.state === 'signed-in' &&
      session.subject === subject &&
      session.csrfToken ? (
        <MixedRealmDesk
          lists={NamedRealmLists}
          key={changesVisit}
          rows={active}
          locale={locale}
          reader={subject}
          credential={() =>
            reading.current() && readingOrigin.credential(0) === session.csrfToken ? session.csrfToken : null
          }
        />
      ) : null}
      {kind === 'subject' &&
      page.signedIn &&
      !addressRejected &&
      !page.forbidden &&
      !page.cursorReset &&
      !status &&
      !navigation?.busy &&
      !reading.suspended &&
      readingOrigin.hydrated &&
      readingOrigin.authoritative &&
      readingOrigin.allowed[0] &&
      subject &&
      session.state === 'signed-in' &&
      session.subject === subject &&
      session.csrfToken ? (
        <SubjectChangesDesk
          key={changesVisit}
          rows={active}
          locale={locale}
          reader={subject}
          credential={() =>
            reading.current() && readingOrigin.credential(0) === session.csrfToken ? session.csrfToken : null
          }
        />
      ) : null}
    </>
  );
  const directory =
    !addressRejected && !page.forbidden && (active.length || removed) ? (
      <>
        <ul
          className="min-w-0 list-none divide-y divide-border empty:hidden"
          aria-label={m.library_following_heading()}
        >
          {visible.map((row) => {
            const { follow, actionTitle } = row;
            if (removedIds.has(follow.targetId)) {
              const available = row.destination && (row.destination.kind !== 'collection' || canReadCollection);
              return (
                <li
                  key={follow.targetId}
                  className="flex flex-wrap items-center justify-between gap-2 px-1 py-3 sm:px-3"
                >
                  <div className="min-w-0 flex-1 basis-40 text-sm text-muted-foreground wrap-anywhere">
                    <p role="status">{m.library_follow_removed()}</p>
                    <bdi className="font-medium text-foreground">{actionTitle}</bdi>
                  </div>
                  {available && (
                    <FollowTargetControl
                      origin={origin}
                      intentOwner={intentOwnerFor(follow.targetId)}
                      targetId={follow.targetId}
                      labelContext={actionTitle}
                      following={false}
                      disabled={!!status || reading.suspended}
                      {...(navigation ? { onRemovalUnsettledChange: navigation.removalChanged } : {})}
                      onRefollowed={() => {
                        if (!origin.isCurrent()) return;
                        if (
                          document.activeElement === document.body ||
                          document.activeElement?.closest('[data-slot="follow-control"]')
                        )
                          focusAfterRefollow.current = follow.targetId;
                        reading.close(false);
                        setRefollowed((current) => new Set(current).add(follow.targetId));
                        setRemovedIds((current) => {
                          const next = new Set(current);
                          next.delete(follow.targetId);
                          return next;
                        });
                      }}
                    />
                  )}
                </li>
              );
            }
            return (
              <FollowingReadingRow
                key={follow.targetId || follow.idempotencyKey}
                row={row}
                selected={reading.selection?.row.follow.targetId === follow.targetId}
                suspended={reading.suspended}
                disabled={!!status || !follow.targetId}
                canReadCollection={canReadCollection}
                current={reading.current}
                frontier={
                  readingOrigin.subject
                    ? followingReturnFrontier(locale, readingOrigin.subject, cursor, kind, follow.targetId)
                    : null
                }
                inspect={(trigger) => {
                  const current = prepared.byId.get(follow.targetId);
                  if (reading.selection?.row === row) reading.close();
                  else if (current) reading.select(current, trigger);
                }}
                controls={
                  follow.targetId ? (
                    <span hidden={!canUnfollow}>
                      <FollowTargetControl
                        origin={origin}
                        intentOwner={intentOwnerFor(follow.targetId)}
                        targetId={follow.targetId}
                        panelTarget={actionTitle}
                        allowPublic={!!follow.target && (follow.targetType !== 'collection' || canReadCollection)}
                        following
                        disabled={!!status}
                        idempotencyKey={follow.idempotencyKey}
                        menuTitle={m.library_follow_more_actions({ title: actionTitle })}
                        {...(navigation ? { onRemovalUnsettledChange: navigation.removalChanged } : {})}
                        onReview={onReview ? () => onReview(follow.targetId) : undefined}
                        onRemoved={() => {
                          if (!origin.isCurrent()) return;
                          const selected = reading.selection?.row.follow.targetId === follow.targetId;
                          if (selected) reading.close(false);
                          const index = displayed.indexOf(row);
                          const neighbor = displayed[index + 1] ?? displayed[index - 1];
                          const trigger = neighbor && followingReturnTrigger(article.current, neighbor.follow.targetId);
                          const fallback = trigger || listHeading.current;
                          const focused = document.activeElement;
                          if (
                            focused === document.body ||
                            focused?.closest<HTMLElement>('[data-follow-target]')?.dataset.followTarget ===
                              follow.targetId ||
                            (selected && focused?.closest('#following-inspection'))
                          )
                            fallback?.focus();
                          // A menu portal can own focus until its trigger has already disappeared.
                          window.requestAnimationFrame?.(() => {
                            if (origin.isCurrent() && fallback?.isConnected && document.activeElement === document.body)
                              fallback.focus();
                          });
                          setRemovedIds((current) => new Set(current).add(follow.targetId));
                        }}
                      />
                    </span>
                  ) : null
                }
              />
            );
          })}
        </ul>
      </>
    ) : null;
  const sparseKind = !active.length && nextCursor ? followingKindLabel(kind) : null;
  const nextLabel =
    sparseKind && kind !== 'all' ? m.following_navigation_next_kind({ kind: sparseKind }) : m.library_next_page();
  const empty =
    !active.length && !addressRejected && !page.forbidden && page.signedIn && !status ? (
      <ResultEmptyState
        locale={locale}
        headingLevel={2}
        title={
          !firstPageEmpty
            ? m.library_following_page_empty()
            : kind === 'all'
              ? m.library_following_empty()
              : m.following_empty_kind({ kind: followingKindLabel(kind) })
        }
        description={sparseKind ? m.following_navigation_more({ kind: sparseKind }) : undefined}
        actions={
          nextCursor || navigationDisabled ? null : kind !== 'all' && kind !== 'realm_category' ? (
            <FollowingDirectoryLinks kind={kind} locale={locale} />
          ) : (
            <a href={`/${locale}/search`} className={buttonVariants({ variant: 'outline' })}>
              {m.search_heading()}
            </a>
          )
        }
      />
    ) : null;
  const windowNavigation =
    !addressRejected && !page.forbidden && page.signedIn && (nextCursor || restart || navigation?.previous) ? (
      <Exposure operation="follow.list">
        <nav
          aria-label={m.library_following_heading()}
          className={
            active.length ? 'flex flex-wrap items-center gap-2' : 'flex flex-wrap items-center justify-center gap-2'
          }
          aria-busy={navigation?.busy || undefined}
        >
          {navigation?.previous ? (
            navigationDisabled ? (
              <Button className="ui-control" variant="outline" disabled>
                {m.following_navigation_previous()}
              </Button>
            ) : (
              <Link
                to="/library/following"
                preload={false}
                search={{
                  ...(navigation.previous.cursor === null ? {} : { cursor: navigation.previous.cursor }),
                  ...(navigation.previous.kind === 'all' ? {} : { kind: navigation.previous.kind }),
                }}
                onClick={(event) => navigate(event, navigation.previous!, 'previous')}
                className={buttonVariants({ variant: 'outline' })}
              >
                {m.following_navigation_previous()}
              </Link>
            )
          ) : null}
          {nextCursor ? (
            navigationDisabled ? (
              <Button className="ui-control" disabled>
                {nextLabel}
              </Button>
            ) : (
              <Link
                to="/library/following"
                preload={false}
                search={{ cursor: nextCursor, ...(kind === 'all' ? {} : { kind }) }}
                onClick={(event) => navigate(event, { cursor: nextCursor, kind }, 'next')}
                className={buttonVariants({ variant: 'default' })}
              >
                {nextLabel}
              </Link>
            )
          ) : null}
          {restart && navigation?.previous?.cursor !== null ? (
            navigationDisabled ? (
              <Button className="ui-control" variant="outline" disabled>
                {m.library_collections_first_page()}
              </Button>
            ) : (
              <Link
                to="/library/following"
                preload={false}
                search={kind === 'all' ? {} : { kind }}
                onClick={(event) => navigate(event, { cursor: null, kind }, 'first')}
                className={buttonVariants({ variant: 'outline' })}
              >
                {m.library_collections_first_page()}
              </Link>
            )
          ) : null}
        </nav>
      </Exposure>
    ) : null;
  const selected = reading.selection;
  const inspection = selected ? (
    <FollowingInspection
      key={selected.id}
      selection={selected}
      subject={readingOrigin.subject}
      locale={locale}
      canReadCollection={canReadCollection}
      close={reading.close}
      readRealm={readRealm}
      returnFrontier={
        readingOrigin.subject
          ? followingReturnFrontier(locale, readingOrigin.subject, cursor, kind, selected.row.follow.targetId)
          : null
      }
    />
  ) : null;

  return (
    <FollowingWorkspace
      articleRef={article}
      headingRef={listHeading}
      kind={kind}
      kindChangeDisabled={kindChangeDisabled}
      onMove={navigate}
      onRefresh={refreshAction}
      refreshDisabled={!!status || navigationDisabled}
      tools={
        !addressRejected && !page.forbidden && active.length > 0 && !status && !reading.suspended ? (
          <FollowingPageTools
            current={reading.current}
            view={pageView}
            shown={displayed.length}
            hasUnavailable={active.some((row) => !row.follow.target)}
            total={active.length}
            disabled={navigationDisabled}
            change={(next) => {
              if (!reading.current()) return;
              if (next.query !== pageView.query || next.unavailableOnly !== pageView.unavailableOnly)
                reading.close(false);
              setPageView(next);
            }}
          />
        ) : null
      }
      windowStatus={windowStatus}
      directory={
        <>
          {directory}
          {empty}
        </>
      }
      windowNavigation={windowNavigation}
      inspection={inspection}
      locale={locale}
      showDirectory={active.length > 0}
      showLinks={page.signedIn && !page.forbidden && !addressRejected && !status && !navigationDisabled}
    />
  );
}
