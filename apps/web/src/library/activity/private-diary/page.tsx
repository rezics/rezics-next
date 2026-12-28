import { ActivityNavigation } from '../navigation';
import { PageContent } from '../../../shell/page-content';
import { PageHeading } from '../../../shell/page-heading';
import { useLocation, useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { reviewReport } from './undated';
import { useMemo, useLayoutEffect, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useOperation } from '../../application';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { useSession } from '../../application';
import type { DiaryPage } from '@rezics/client';
import type { PrivateDiaryLoad, PrivateDiaryLoadResult } from './server';
import { cancelPrivateDiary } from './server';
import { shelfHref } from '../../shelf/shelf-params';
import { plannedFilms } from '../progress/film-viewings';
import type { FilmDeparture } from './film-transfer/departure';
import { FilmTransfer } from './film-transfer/transfer';
import { filmViewings } from './film-journal';
import { ReadingDay } from './reading-occurrence';
import { chronologicalGroups } from './timeline';
import { ReadingPeriod, diaryPeriodTitle } from './reading-period';
import { ReadingWorkspace } from './reading-workspace';
import { PrivateDiaryWindowNavigation } from './window-navigation';

type ReaderSession = ReturnType<typeof useSession>;
type NonPageDiaryRead = Exclude<PrivateDiaryLoad['diary'], { kind: 'ready' }>;
export type PrivateDiaryReadingLoadResult =
  | (Omit<PrivateDiaryLoad, 'diary'> & {
      diary: { kind: 'ready'; page: DiaryPage } | NonPageDiaryRead;
    })
  | Exclude<PrivateDiaryLoadResult, PrivateDiaryLoad>;

import {
  diaryReturnContext,
  diaryRouteSearch,
  diarySearch,
  sameDiaryAddress,
  safeReturnTo,
  type DiaryAddress,
} from './address';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { Input } from '@rezics/ui/shadcn/input';

export function PrivateDiaryPage({
  loaded,
  session,
  returnTo,
  address = {},
}: {
  loaded: PrivateDiaryReadingLoadResult;
  session: ReaderSession;
  returnTo?: string | undefined;
  address?: DiaryAddress;
}) {
  const router = useRouter();
  const location = useLocation();
  const allowed = useOperation('progress_session.list');
  const shelfAllowed = useOperation('library_entry.list');
  const canOpenSession = useOperation('progress_session.read');
  const canReadJournal = useOperation('progress_session_journal.read');
  const canUpdateJournal = useOperation('progress_session_journal.update');
  const live = useRef(true);
  const filmDeparture = useRef<FilmDeparture>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const [closing, setClosing] = useState(false);
  const [closeRetry, setCloseRetry] = useState<{
    destination: string | undefined;
    source: string;
    viewer: string;
    csrfToken: string;
    continuation: string;
  } | null>(null);
  const [replacementRetry, setReplacementRetry] = useState<{
    source: string;
    viewer: string;
    csrfToken: string;
    continuation: string;
  } | null>(null);
  const [windowVersion, setWindowVersion] = useState(0);
  const occurrencesHeading = useRef<HTMLHeadingElement>(null);
  const focusedReturn = useRef<string | null>(null);
  const currentReturn = safeReturnTo(returnTo ?? address.returnTo ?? `/${getLocale()}/library`);
  const load =
    allowed &&
    location.pathname.endsWith('/library/history') &&
    loaded.kind === 'ready' &&
    sameDiaryAddress(loaded.address, address) &&
    sameDiaryAddress(address, diarySearch(location.search)) &&
    session.state === 'signed-in' &&
    loaded.viewer === session.subject &&
    loaded.csrfToken === session.csrfToken;
  const authorizedLoad = load ? loaded : null;
  const authenticated = authorizedLoad !== null;
  const sourceKey = JSON.stringify([
    session.state,
    session.subject,
    session.csrfToken,
    allowed,
    loaded.kind === 'ready' ? loaded.viewer : null,
    loaded.kind === 'ready' ? loaded.csrfToken : null,
  ]);
  const navigationRef = useRef<PrivateDiaryWindowNavigation | null>(null);
  if (!navigationRef.current) navigationRef.current = new PrivateDiaryWindowNavigation(sourceKey);
  const navigation = navigationRef.current;
  if (navigation.source !== sourceKey) navigation.resetSource(sourceKey);
  const binding = useRef({ loaded, address, session, href: location.href, source: sourceKey });
  binding.current = { loaded, address, session, href: location.href, source: sourceKey };
  const retired =
    authorizedLoad?.diary.kind === 'retired' ||
    authorizedLoad?.summary.kind === 'retired' ||
    authorizedLoad?.reportedYear?.kind === 'retired';
  const page = !retired && authorizedLoad?.diary.kind === 'ready' ? authorizedLoad.diary.page : null;
  const yearSummary = authorizedLoad?.reportedYear;
  const currentPage =
    address.year === undefined ||
    (yearSummary?.kind === 'ready' &&
      yearSummary.value.year === address.year &&
      page?.currentness?.revision === yearSummary.value.currentness.revision &&
      (address.snapshot === undefined || address.snapshot === page.currentness?.revision));
  const stalePage =
    authorizedLoad?.diary.kind === 'stale' ||
    (page !== null &&
      ((address.snapshot !== undefined && address.snapshot !== page.currentness?.revision) ||
        (address.year !== undefined &&
          yearSummary?.kind === 'ready' &&
          page.currentness?.revision !== yearSummary.value.currentness.revision)));
  const review = address.review;
  const report = reviewReport(address);
  // Filter only the admitted window. Never infer a finish from the recorded timestamp.
  const visiblePage = useMemo(() => {
    if (!currentPage || !page) return null;
    if (!review) return page;
    const occurrences = page.occurrences.filter(
      (row) =>
        row.state === 'completed' &&
        row.reportedDates.availability === 'available' &&
        row.reportedDates.finishDate === null,
    );
    return { ...page, occurrences };
  }, [page, currentPage, review]);
  const unreadable =
    review &&
    page?.occurrences.some((row) => row.state === 'completed' && row.reportedDates.availability !== 'available');
  const viewings = filmViewings(visiblePage);
  const showFirstUse =
    !review && visiblePage && !address.cursor && !address.startAt && !visiblePage.next && address.year === undefined;
  const pageRefusal =
    authorizedLoad?.diary.kind === 'denied' || authorizedLoad?.diary.kind === 'closed'
      ? authorizedLoad.diary.kind
      : null;
  const periodRead = address.year === undefined ? authorizedLoad?.summary : yearSummary;
  const pageUnavailable = authorizedLoad?.diary.kind === 'unavailable' || authorizedLoad?.diary.kind === 'conflict';
  const admitted = authenticated && !retired && authorizedLoad?.diary.kind === 'ready' && page !== null && currentPage;
  const activeCloseRetry = closeRetry?.source === sourceKey ? closeRetry : null;
  const activeReplacementRetry = replacementRetry?.source === sourceKey ? replacementRetry : null;
  const navigationReady =
    admitted &&
    navigation.source === sourceKey &&
    navigation.canUse(address) &&
    !closing &&
    !activeCloseRetry &&
    !activeReplacementRetry;
  const previousAddress = navigationReady ? navigation.previousAddress() : null;
  const canStartFirst = navigationReady && navigation.canStartFirst(address);
  const entry = location.state.__TSR_key;
  const owner = JSON.stringify([authorizedLoad?.viewer, visiblePage?.currentness?.revision]);
  const [returned, setReturned] = useState<{ entry: string | undefined; owner: string; id: string | undefined }>();
  useLayoutEffect(() => {
    const heading = occurrencesHeading.current;
    if (!heading || !visiblePage || !canOpenSession) return;
    const request = JSON.stringify([entry, location.href, owner]);
    if (focusedReturn.current === request) return;
    focusedReturn.current = request;
    if (address.startAt && !visiblePage.occurrences.length) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView?.({ block: 'center' });
      return;
    }
    const target = (id: string) =>
      visiblePage.occurrences.some((row) => row.id === id)
        ? (document.getElementById('diary-occurrence-' + id) ?? undefined)
        : undefined;
    // Browser traversal names the actual opener. URL focus is for direct and explicit returns.
    let selected: string | undefined;
    if (
      restoreHistoryReturnFocus(router, 'library-diary', heading, owner, (id) => {
        selected = id;
        return target(id);
      })
    ) {
      setReturned({ entry, owner, id: selected });
      return;
    }
    const selectedId = address.focus ?? address.startAt;
    const link = selectedId && target(selectedId);
    if (!link && selectedId && review) {
      heading.focus();
    } else if (link) {
      link.focus({ preventScroll: true });
      link.scrollIntoView?.({ block: 'center' });
    }
  }, [router, entry, location.href, visiblePage, canOpenSession, owner, address.focus, address.startAt, review]);
  useEffect(() => {
    const change = navigation.observe({
      source: sourceKey,
      address,
      admitted: Boolean(admitted),
      continuation: page?.continuation,
      load: loaded,
      retire: retired || stalePage || pageRefusal !== null,
    });
    if (change.changed) setWindowVersion((version) => version + 1);
    if (change.focus && admitted && navigation.canUse(address) && location.pathname.endsWith('/library/history'))
      occurrencesHeading.current?.focus();
    if (change.cancelContinuation && authorizedLoad) {
      const identity = authorizedLoad;
      const expected = binding.current;
      const continuation = change.cancelContinuation;
      void cancelPrivateDiary({
        data: { viewer: identity.viewer, csrfToken: identity.csrfToken, continuation },
      })
        .catch(() => 'unavailable' as const)
        .then((result) => {
          const current = binding.current;
          if (
            !live.current ||
            current.href !== expected.href ||
            current.loaded !== expected.loaded ||
            current.source !== expected.source ||
            current.session.subject !== expected.session.subject ||
            current.session.csrfToken !== expected.session.csrfToken ||
            !navigation.canUse(current.address)
          )
            return;
          if (result === 'unavailable')
            setReplacementRetry({
              source: sourceKey,
              viewer: identity.viewer,
              csrfToken: identity.csrfToken,
              continuation,
            });
        });
    }
  }, [
    admitted,
    address,
    authorizedLoad,
    loaded,
    location.href,
    location.pathname,
    navigation,
    page?.continuation,
    pageRefusal,
    retired,
    sourceKey,
    stalePage,
    windowVersion,
  ]);
  useEffect(() => {
    if (retired) window.location.assign(currentReturn);
  }, [currentReturn, retired]);

  useEffect(() => {
    setCloseRetry(null);
    setReplacementRetry(null);
  }, [sourceKey]);

  function moveWindow(movement: 'next' | 'previous' | 'first', target: DiaryAddress, focus: boolean) {
    const proceed = () => changeWindow(movement, target, focus);
    if (!filmDeparture.current?.protect('leave', proceed)) proceed();
  }

  function changeWindow(movement: 'next' | 'previous' | 'first', target: DiaryAddress, focus: boolean) {
    if (!navigationReady || !navigation.stage(movement, { ...target, returnTo: currentReturn }, focus)) return;
    setWindowVersion((version) => version + 1);
    void router.navigate({
      to: '/library/history',
      replace: true,
      search: diaryRouteSearch({ ...target, returnTo: currentReturn }),
    });
  }

  async function retryReplacementCancellation() {
    if (!activeReplacementRetry || !authorizedLoad) return;
    const attempt = activeReplacementRetry;
    const expected = binding.current;
    const result = await cancelPrivateDiary({
      data: { viewer: attempt.viewer, csrfToken: attempt.csrfToken, continuation: attempt.continuation },
    }).catch(() => 'unavailable' as const);
    const current = binding.current;
    if (
      !live.current ||
      current.href !== expected.href ||
      current.loaded !== expected.loaded ||
      current.source !== expected.source ||
      current.session.subject !== expected.session.subject ||
      current.session.csrfToken !== expected.session.csrfToken
    )
      return;
    if (result !== 'unavailable') setReplacementRetry(null);
  }

  // Guard before staging a move or cancelling the current continuation. Both
  // remove the import from the tree before the router sees a destination.
  function closeDiary(destination = activeCloseRetry?.destination, reason: 'session' | 'leave' = 'leave') {
    const proceed = () => void finishClose(destination);
    if (!filmDeparture.current?.protect(reason, proceed)) proceed();
  }

  async function finishClose(destination?: string) {
    if (closing) return;
    const leave = () => {
      if (destination) void router.navigate({ href: destination });
      else window.location.assign(currentReturn);
    };
    const continuation = activeCloseRetry?.continuation ?? navigation.continuation ?? page?.continuation;
    if (!authorizedLoad || retired || !continuation) {
      leave();
      return;
    }
    const identity = activeCloseRetry ?? {
      destination,
      source: sourceKey,
      viewer: authorizedLoad.viewer,
      csrfToken: authorizedLoad.csrfToken,
      continuation,
    };
    const expected = binding.current;
    setClosing(true);
    const result = await cancelPrivateDiary({
      data: {
        viewer: identity.viewer,
        csrfToken: identity.csrfToken,
        continuation: identity.continuation,
      },
    }).catch(() => 'unavailable' as const);
    const current = binding.current;
    if (!live.current) return;
    setClosing(false);
    if (
      current.href !== expected.href ||
      current.loaded !== expected.loaded ||
      current.source !== expected.source ||
      current.session.subject !== expected.session.subject ||
      current.session.csrfToken !== expected.session.csrfToken ||
      !sameDiaryAddress(current.address, expected.address)
    )
      return;
    if (result === 'unavailable') {
      setCloseRetry(identity);
      return;
    }
    setCloseRetry(null);
    leave();
  }

  const firstPage = canStartFirst ? (
    <Button
      type="button"
      variant="outline"
      className="ui-control"
      onClick={(event) =>
        moveWindow(
          'first',
          {
            review,
            year: address.year,
            month: address.month,
            snapshot: address.snapshot,
          },
          event.detail === 0,
        )
      }
    >
      {m.library_continue_first_window()}
    </Button>
  ) : null;
  const routeNavigationAvailable = !closing && !activeCloseRetry && !activeReplacementRetry;

  return (
    <PageContent className="@container/diary mx-auto w-full min-w-0 max-w-6xl space-y-4 [overflow-wrap:anywhere]">
      {routeNavigationAvailable ? (
        <ActivityNavigation
          active="history"
          year={address.year}
          currentHref={`/${getLocale()}${diaryReturnContext(address)}`}
          onClickCapture={(event) => {
            if (
              event.defaultPrevented ||
              event.button !== 0 ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey
            )
              return;
            const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
            if (!link || link.target || link.hasAttribute('download') || link.origin !== window.location.origin) return;
            if (link.ariaCurrent === 'page') {
              event.preventDefault();
              return;
            }
            if (!navigation.continuation && !page?.continuation) return;
            event.preventDefault();
            void closeDiary(link.pathname + link.search);
          }}
        />
      ) : null}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading>{m.library_diary_heading()}</PageHeading>
          <div className="flex flex-wrap gap-2">
            {navigationReady && authorizedLoad && (
              <FilmTransfer
                key={sourceKey}
                viewer={authorizedLoad.viewer}
                csrfToken={authorizedLoad.csrfToken}
                departure={filmDeparture}
                leave={(href) => closeDiary(href, 'session')}
              />
            )}
            {authenticated && !retired && shelfAllowed && !activeCloseRetry && (
              <Button
                className="ui-control"
                type="button"
                variant="ghost"
                disabled={closing}
                onClick={() => void closeDiary(shelfHref(getLocale(), plannedFilms))}
              >
                {m.library_film_planned()}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="ui-control h-auto max-w-full whitespace-normal"
              disabled={closing}
              onClick={() => void closeDiary(activeCloseRetry ? activeCloseRetry.destination : report?.href)}
            >
              {closing
                ? m.library_diary_closing()
                : activeCloseRetry
                  ? m.library_bulk_recovery_cancel_retry()
                  : (report?.label ?? m.library_diary_return())}
            </Button>
          </div>
        </div>
        {activeCloseRetry || activeReplacementRetry ? (
          <p role="status">{m.library_diary_cancel_unavailable()}</p>
        ) : null}
        {activeReplacementRetry ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={() => void retryReplacementCancellation()}
          >
            {m.library_bulk_recovery_cancel_retry()}
          </Button>
        ) : null}
      </header>

      {retired ? (
        <p role="status" className="text-muted-foreground">
          {m.library_diary_session_ended()}
        </p>
      ) : null}

      {authenticated && !retired && routeNavigationAvailable ? (
        <form
          action={`/${getLocale()}/library/history`}
          method="get"
          className="flex min-w-0 flex-wrap items-center gap-2 border-b pb-3"
          onSubmit={(event) => {
            event.preventDefault();
            const selection = diarySearch({ year: new FormData(event.currentTarget).get('year') });
            if (selection.year !== undefined)
              void router.navigate({
                to: '/library/history',
                search: { year: selection.year.toString(), returnTo: currentReturn },
              });
          }}
        >
          <input type="hidden" name="returnTo" value={currentReturn} />
          <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{m.library_diary_year_select()}</span>
            <Input
              key={address.year ?? 'all'}
              className="w-24 max-w-full"
              name="year"
              inputMode="numeric"
              pattern="(?!0+$)[0-9]{1,4}"
              title={m.library_insights_invalid_year()}
              required
              defaultValue={address.year ?? ''}
            />
          </label>
          <Button type="submit" className="ui-control">
            {m.library_diary_year_show()}
          </Button>
          <Link
            to="/library/history"
            preload={false}
            search={diaryRouteSearch({ review: review ? undefined : 'undated', returnTo: currentReturn })}
            className={buttonVariants({ variant: 'link', className: 'ui-control whitespace-normal text-start' })}
          >
            {review ? m.library_diary_undated_all() : m.library_diary_undated()}
          </Link>
        </form>
      ) : null}
      {!authenticated ? (
        <p role="status" className="text-muted-foreground">
          {session.state === 'unknown' ? m.library_diary_loading() : m.library_diary_unavailable()}
        </p>
      ) : retired ? null : (
        <ReadingWorkspace
          periodContext={
            review ? (
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>{m.library_diary_undated_scope()}</p>
                {visiblePage && canOpenSession && canReadJournal && canUpdateJournal && !unreadable ? (
                  <p>{m.library_diary_undated_help()}</p>
                ) : null}
              </div>
            ) : routeNavigationAvailable && authorizedLoad ? (
              <ReadingPeriod
                address={address}
                returnTo={currentReturn}
                allTime={authorizedLoad.summary}
                reportedYear={authorizedLoad.reportedYear}
                retry={pageUnavailable ? undefined : () => void router.invalidate()}
              />
            ) : null
          }
          timeline={
            visiblePage ? (
              <section aria-labelledby="library-diary-occurrences" className="min-w-0 space-y-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <h2
                      id="library-diary-occurrences"
                      ref={occurrencesHeading}
                      tabIndex={-1}
                      className="h-auto min-w-0 text-xl font-semibold [overflow-wrap:anywhere]"
                    >
                      {review ? m.library_diary_undated() : m.library_diary_occurrences()}
                    </h2>
                    {address.startAt && visiblePage.occurrences.length ? firstPage : null}
                  </div>
                  {review && page ? (
                    <>
                      {!unreadable || visiblePage.occurrences.length ? (
                        <p className="text-sm">
                          {m.library_diary_undated_page({
                            matches: visiblePage.occurrences.length,
                            total: page.occurrences.length,
                          })}
                        </p>
                      ) : null}
                      {unreadable && visiblePage.occurrences.length ? (
                        <p role="status" className="text-sm">
                          {m.library_diary_undated_unavailable()}
                        </p>
                      ) : null}
                      {address.focus && !visiblePage.occurrences.some((row) => row.id === address.focus) ? (
                        <p role="status" className="text-sm">
                          {m.library_diary_undated_moved()}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {address.startAt && visiblePage.occurrences.length ? (
                    <p className="text-sm font-medium">
                      {diaryPeriodTitle(address)} · {m.library_diary_anchored()}
                    </p>
                  ) : null}
                  {visiblePage.occurrences.length ? (
                    <p className="text-sm text-muted-foreground">{m.library_diary_period_order()}</p>
                  ) : null}
                </div>
                {visiblePage.occurrences.length === 0 ? (
                  <EmptyState
                    title={
                      unreadable
                        ? m.library_diary_undated_unavailable()
                        : review
                          ? m.library_diary_undated_empty()
                          : address.startAt
                            ? m.library_diary_anchor_missing()
                            : m.library_diary_page_empty()
                    }
                    headingLevel={3}
                    density="compact"
                    role="status"
                    description={showFirstUse ? m.library_history_first_use() : null}
                    actions={
                      address.startAt ? (
                        <>
                          {address.year !== undefined ? (
                            <Link
                              to="/library/history"
                              preload={false}
                              search={diaryRouteSearch({ startAt: address.startAt, returnTo: currentReturn })}
                              className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                            >
                              {m.library_diary_show_entry()} · {m.library_diary_period_all_time()}
                            </Link>
                          ) : null}
                          {firstPage}
                        </>
                      ) : showFirstUse ? (
                        <Link
                          to="/library"
                          className={buttonVariants({
                            variant: 'outline',
                            className: 'ui-control',
                          })}
                        >
                          {m.library_history_open_library()}
                        </Link>
                      ) : null
                    }
                  />
                ) : (
                  <div className="min-w-0 space-y-7">
                    {chronologicalGroups(visiblePage.occurrences, (row) => row.recordedStartedAt).map((group) => (
                      <ReadingDay
                        key={`${group.date}:${group.offset}`}
                        group={group}
                        viewings={viewings}
                        page={visiblePage}
                        address={
                          returned && returned.entry === entry && returned.owner === owner
                            ? { ...address, focus: returned.id }
                            : address
                        }
                        onOpen={(event) => {
                          rememberHistoryReturnFocus(router, 'library-diary', event, owner);
                        }}
                        returnTo={currentReturn}
                        canOpenSession={canOpenSession}
                      />
                    ))}
                  </div>
                )}
              </section>
            ) : null
          }
          recovery={
            stalePage ? (
              <section className="min-w-0 rounded-md border p-4">
                <p>{m.library_diary_stale()}</p>
                <Link
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'ui-control mt-2',
                  })}
                  to="/library/history"
                  search={{
                    review,
                    year: address.year?.toString(),
                    month: address.month?.toString(),
                    focus: address.focus,
                    returnTo: currentReturn,
                  }}
                >
                  {m.library_diary_restart()}
                </Link>
              </section>
            ) : pageRefusal && (!routeNavigationAvailable || pageRefusal !== periodRead?.kind) ? (
              <p role="status" className="min-w-0 wrap-anywhere text-muted-foreground">
                {pageRefusal === 'closed' ? m.platform_closed_message() : m.ctxw_denied()}
              </p>
            ) : pageUnavailable ? (
              <section className="min-w-0 rounded-md border p-4">
                <p>{m.library_diary_read_unavailable()}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control mt-2"
                  onClick={() => void router.invalidate()}
                >
                  {m.library_window_retry()}
                </Button>
              </section>
            ) : null
          }
          windowNavigation={
            visiblePage ? (
              <section className="min-w-0 space-y-3">
                <div className="flex min-w-0 flex-wrap gap-2">
                  {navigationReady ? (
                    <>
                      {previousAddress ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control"
                          onClick={(event) => moveWindow('previous', previousAddress, event.detail === 0)}
                        >
                          {m.library_continue_previous_window()}
                        </Button>
                      ) : null}
                      {!address.startAt ? firstPage : null}
                      {visiblePage.next ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control"
                          onClick={(event) =>
                            moveWindow(
                              'next',
                              {
                                review,
                                cursor: visiblePage.next!,
                                year: address.year,
                                month: address.month,
                                snapshot: address.snapshot,
                              },
                              event.detail === 0,
                            )
                          }
                        >
                          {m.library_diary_next()}
                        </Button>
                      ) : review || visiblePage.occurrences.length || address.cursor ? (
                        <p className="h-auto min-w-0 self-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          {m.library_diary_end()}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </section>
            ) : null
          }
        />
      )}
    </PageContent>
  );
}
