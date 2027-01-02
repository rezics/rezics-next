import { useContext, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { SortSelector, SortOption } from '@rezics/ui/sort-selector';
import { cn } from '@rezics/ui/utils';
import { ChevronRight } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { useSearchLibraryActionHost } from '../../search/library-action-port';
import { websiteSignInHref } from '../../session/return-target';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { threadLocation } from '../../threads/thread-href';
import { FeedRows } from '../feed/feed-results';
import { FeedCard, FeedCardHeader } from '@rezics/ui/feed-card';
import { reviewFilterNavigation } from './followed-reviews';
import { linkClass, linkColor, type LinkProps } from './shared';
import type { CommunityEntry } from './subject-community';
import { CommunityByline, CommunityPostPreview } from './subject-community-card-view';
import { SubjectCommunityInteractions } from './subject-community-interactions';
import { communityRegionAnchor, followReviewLink, subjectPublicationHref } from './subject-community-navigation';
import { SubjectCommunityPreview } from './subject-community-preview';
import {
  SubjectCommunityRefreshContext,
  SubjectCommunityVerificationContext,
  type CommunityWindow,
} from './subject-community-window';
import { OverviewContext } from './overview-context';
import { GLOBAL } from './subject-ratings';
import { focusReviewOrder, rememberBookReviewReturn } from './subject-review-history';
import { SubjectReviewRow } from './subject-review-row';

export const actionClass = `${linkClass} ${linkColor} inline-flex max-w-full items-center text-sm font-medium whitespace-normal [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`;
const isDomElement = (value: EventTarget | null | undefined): value is Element => {
  const ctor = globalThis.Element;
  return typeof ctor === 'function' && value instanceof ctor;
};

/**
 * Current creation advice opens the composer with the Subject and regional return.
 */
function CommunityEntryPanel({
  entry,
  subject,
  locale,
  review,
  placeId,
  returnTo,
  retryHref,
}: {
  entry: CommunityEntry | undefined;
  subject: { id: string; label: string };
  locale: string;
  review: boolean;
  placeId: string;
  returnTo?: string;
  retryHref: string;
}) {
  const options = { locale: locale as never };
  if (!entry) return null;
  const direct = !review && placeId !== GLOBAL;
  const unavailable = direct
    ? m.my_realms_actions_unavailable({}, options)
    : m.subject_community_board_unavailable({}, options);
  if (entry.state === 'concealed')
    return (
      <p data-slot="community-entry" data-state="concealed" role="status" className="text-sm text-muted-foreground">
        {direct ? unavailable : m.subject_community_entry_concealed({}, options)}
      </p>
    );
  if (entry.state === 'unavailable' || (direct && !returnTo))
    return (
      <div
        data-slot="community-entry"
        data-state="unavailable"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
      >
        <p role="status">{unavailable}</p>
        <a data-slot="retry" className={actionClass} href={retryHref}>
          {m.subject_section_retry({}, options)}
        </a>
      </div>
    );
  const composer = subjectPublicationHref({
    locale,
    placeId,
    subjectId: subject.id,
    kind: review ? 'review' : 'discussion',
    ...(returnTo ? { returnTo } : {}),
  });
  return (
    <div
      data-slot="community-entry"
      data-state={entry.action}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
    >
      {(entry.action === 'allowed' || entry.action === 'sign-in') && (
        <a
          data-slot="community-entry-start"
          className={
            direct
              ? cn(buttonVariants(), 'h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]')
              : actionClass
          }
          href={entry.action === 'sign-in' ? websiteSignInHref(composer) : composer}
        >
          {direct
            ? m.board_start_thread({}, options)
            : review
              ? m.subject_community_review({}, options)
              : m.subject_community_discuss({}, options)}
        </a>
      )}
      {entry.action === 'denied' && (
        <p role="status" data-slot="community-entry-denied">
          {direct ? m.thread_write_forbidden({}, options) : m.subject_community_entry_denied({}, options)}
        </p>
      )}
      {entry.action === 'unavailable' && (
        <>
          <p role="status">{unavailable}</p>
          <a data-slot="retry" className={actionClass} href={retryHref}>
            {m.subject_section_retry({}, options)}
          </a>
        </>
      )}
    </div>
  );
}

export function CommunityDirectoryLink(props: LinkProps) {
  const router = useRouter({ warn: false });
  return <a {...props} onClick={(event) => followReviewLink(router, true, event)} />;
}

export function CommunityOrder({ visit, title }: { visit: CommunityWindow; title: string }) {
  const {
    locale,
    region,
    review,
    subjectReviews,
    href,
    threads,
    next,
    paged,
    section,
    router,
    order,
    links,
    selection,
  } = visit;
  const options = { locale: locale as never };
  const labels = {
    active: m.subject_sort_activity({}, options),
    newest: m.library_sort_newest({}, options),
    oldest: m.library_sort_oldest({}, options),
  };
  // Global Discussion opens the separate all-place feed.
  const sortable =
    region.request &&
    (review || selection?.has('board') || href.includes('realm=')) &&
    (!subjectReviews || threads.length > 1 || next || region.request.cursor || region.request.sort);
  const restoreOrder = subjectReviews && paged && region.state === 'ready';
  function followOrder(event: MouseEvent<HTMLAnchorElement>) {
    const regionId = section.current?.id;
    const destination = event.currentTarget.getAttribute('href');
    const navigation = followReviewLink(router, !paged, event, reviewFilterNavigation(router));
    if (!restoreOrder || !navigation || event.detail !== 0 || !regionId) return;
    // Sorting can remount the whole region before the menu returns keyboard focus.
    void navigation.then(() => {
      if (router?.state.location.publicHref === destination) focusReviewOrder(regionId);
    });
  }
  return sortable ? (
    <SortSelector label={`${title} · ${m.library_sort_by({}, options)}`} current={labels[order]}>
      {(['active', 'newest', 'oldest'] as const).map((sort) => (
        <SortOption key={sort} selected={order === sort} link={<a href={links.ordered(sort)} onClick={followOrder} />}>
          {labels[sort]}
        </SortOption>
      ))}
    </SortSelector>
  ) : null;
}

/** Keep the same region mounted while its rows, filters and optional evidence change. */
export function CommunityFrame({ visit, children }: { visit: CommunityWindow; children: ReactNode }) {
  const {
    id,
    region,
    reading,
    retainPublicRows,
    viewerActionsCurrent,
    review,
    paged,
    subjectReviews,
    updatingReading,
    currentHref,
    state,
    section,
    heading,
    router,
    community,
  } = visit;
  const reader = community?.reader ?? undefined;
  useLayoutEffect(() => {
    const root = section.current;
    if (review || !router || !root || updatingReading || !reading.available || region.state !== 'ready') return;
    restoreHistoryReturnFocus(router, 'subject-conversation', root, reader, (key) => {
      // An overview can repeat the same discussion in different regions.
      const [anchor, href] = key.split('#');
      const origin = anchor && root.ownerDocument.getElementById(anchor);
      if (!origin || origin.dataset.slot !== 'thread-list') return;
      const links = origin.querySelectorAll<HTMLAnchorElement>('a[data-slot="subject-accepted-answer"][href]');
      const title = origin.getAttribute('aria-labelledby');
      return (
        Array.from(links).find((link) => link.getAttribute('href') === href) ??
        (title ? origin.ownerDocument.getElementById(title) : undefined) ??
        undefined
      );
    });
  }, [review, router, section, updatingReading, reading.available, reading.key, region.state, reader]);
  const focused = useRef<EventTarget | null>(null);
  useLayoutEffect(() => {
    // Prefer the matching control after a filter change. A removed card returns to the heading.
    if (!isDomElement(focused.current) || focused.current.isConnected || document.activeElement !== document.body)
      return;
    if (updatingReading) return;
    const previous = focused.current;
    const theme = previous.getAttribute('data-review-theme');
    const stars = previous.getAttribute('data-stars');
    let target: HTMLElement | null | undefined;
    if (theme) {
      const links = section.current?.querySelectorAll<HTMLElement>('[data-review-theme]');
      const match = links && [...links].find((link) => link.dataset.reviewTheme === theme);
      target = match?.getClientRects().length
        ? match
        : (section.current?.querySelector<HTMLElement>(match ? '[data-review-more]' : '[data-review-criteria]') ??
          links?.[0]);
    } else if (stars) {
      target =
        section.current?.querySelector<HTMLElement>(`[data-star-band="${CSS.escape(stars)}"]`) ??
        section.current?.querySelector<HTMLElement>('[data-review-criteria]');
    } else if (previous.matches('[data-review-criterion], [data-review-criteria], [data-review-filters]')) {
      target = section.current?.querySelector<HTMLElement>('[data-review-criteria]');
    }
    (target ?? heading.current)?.focus();
  }, [reading.key, reading.available, updatingReading]);
  return (
    <section
      ref={section}
      id={communityRegionAnchor(id)}
      data-slot={review ? 'review-list' : 'thread-list'}
      data-state={state}
      aria-labelledby={`${id}-title`}
      aria-busy={(updatingReading && subjectReviews) || retainPublicRows || undefined}
      className={cn(
        'min-w-0',
        subjectReviews && 'scroll-mt-44',
        review && paged ? 'space-y-2 sm:space-y-3' : review ? 'space-y-5' : 'space-y-4',
      )}
      onClickCapture={(event) => {
        // A queued private command cannot outlive its observation; public body links remain usable.
        const target = event.target;
        const element = isDomElement(target) ? target : null;
        if (region.state === 'unavailable' && element?.closest('[data-slot="retry"]')) return;
        const privateControl = element?.closest('[data-slot="community-actions"]');
        if (
          ((!reading.available || !reading.isCurrent()) && !retainPublicRows) ||
          (privateControl && (!viewerActionsCurrent || updatingReading))
        ) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (!review && router && event.currentTarget.id) {
          const link = element?.closest<HTMLAnchorElement>('a[data-slot="subject-accepted-answer"][href]');
          if (link)
            rememberHistoryReturnFocus(router, 'subject-conversation', event, reader, {
              link,
              key: `${event.currentTarget.id}#${link.getAttribute('href')}`,
            });
        }
        if (subjectReviews && currentHref && isDomElement(target)) {
          const link = target.closest<HTMLAnchorElement>(
            'a[data-book-review-return][href], a[data-slot="community-activity"][href], [data-slot="review-summary-post"] a[href]',
          );
          if (link) rememberBookReviewReturn(currentHref, link, event.nativeEvent);
        }
      }}
      onFocusCapture={(event) => {
        if (!review || !isDomElement(event.target)) {
          focused.current = event.target;
          return;
        }
        // Removing a selected filter can focus the exiting popup before the new window mounts.
        if (
          isDomElement(focused.current) &&
          focused.current.hasAttribute('data-review-filters') &&
          event.target.matches('[role="dialog"]')
        )
          return;
        focused.current = event.target.closest('[data-review-filters]') ?? event.target;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) focused.current = null;
      }}
    >
      {children}
    </section>
  );
}

export function CommunityFeed({
  visit,
  literary,
  hasInvitation,
}: {
  visit: CommunityWindow;
  literary?: boolean;
  hasInvitation?: boolean;
}) {
  const {
    subject,
    region,
    community,
    reading,
    kind,
    review,
    subjectReviews,
    paged,
    compact,
    signedIn,
    locale,
    now,
    authors,
    viewerActionsCurrent,
    href,
    links,
    following,
    updatingReading,
    router,
    rowHeadingLevel,
    preparedTransport,
    preparedWatch,
    empty,
    next,
    rows,
    returnTo,
    threads,
  } = visit;
  const options = { locale: locale as never };
  const { FollowTarget } = useSearchLibraryActionHost();
  const verification = useContext(SubjectCommunityVerificationContext);
  const refreshAdvice = useContext(SubjectCommunityRefreshContext);
  const reactionsAsOf = region.state === 'ready' ? region.reactionsAsOf : null;
  const currentContext = region.state === 'ready' ? region.context : undefined;
  const editionCriterionOnly =
    !following.active &&
    region.state === 'ready' &&
    region.editionQuestion?.grain === 'release' &&
    region.editionQuestion.id === region.request?.reviewQuery?.ratingQuestionId &&
    !region.request?.reviewQuery?.q &&
    !region.request?.reviewQuery?.reviewTagId;
  const overview = useContext(OverviewContext);
  const inlineDiscussion =
    !review &&
    !paged &&
    currentContext?.place.kind === 'global' &&
    overview?.readingView === 'overview' &&
    overview.subject === currentContext.subjectId &&
    (overview.subjectType === 'rezics:VideoWork' ||
      overview.subjectType === 'schema:Episode' ||
      (overview.subjectType === 'schema:Chapter' && !overview.realm && overview.context?.population.kind !== 'realm'));
  const realmDiscussion = !review && currentContext?.place.kind === 'realm';
  const currentSubject = currentContext?.subjectLabel ?? currentContext?.subjectId;
  const currentPlace = currentContext
    ? currentContext.place.kind === 'global'
      ? m.prq_global({}, options)
      : `${m.realm_resource_label({}, options)} · ${currentContext.place.title}`
    : undefined;
  const retryHref = links.retry;
  const longPage = rows.length > 6;
  const pager = (footer: boolean) => {
    if (region.state !== 'ready' || (!following.active && !paged)) return null;
    const props = {
      section: review ? m.subject_reviews({}, options) : m.subject_discussion({}, options),
      locale,
      offered: next,
      busy: updatingReading,
      footer,
    };
    if (following.active)
      return (
        <VisitedPageNavigation
          {...props}
          current={following.cursor}
          trail={following.trail}
          onSelect={(cursor) => {
            if (!reading.isCurrent()) return;
            visit.heading.current?.focus();
            following.load(cursor);
          }}
        />
      );
    return (
      <VisitedPageNavigation
        {...props}
        current={visit.cursor}
        trail={visit.trail}
        href={links.page}
        {...(footer || !longPage
          ? { nextLinkProps: { 'data-slot': 'community-next', 'aria-describedby': `${visit.id}-title` } }
          : {})}
        onMove={({ href }) => {
          if (!router) return false;
          void router.navigate({ href, resetScroll: true });
        }}
      />
    );
  };
  return (
    <>
      {longPage && pager(false)}
      {currentContext && currentSubject && currentPlace && (
        <p
          data-slot="community-current-context"
          data-context-subject-id={currentContext.subjectId}
          data-context-place-kind={currentContext.place.kind}
          data-context-place-id={currentContext.place.id}
          className={cn(
            'break-words text-sm text-muted-foreground [overflow-wrap:anywhere]',
            (subjectReviews || inlineDiscussion) && 'sr-only',
          )}
        >
          {m.subject_community_context_current({ subject: currentSubject, place: currentPlace }, options)}
        </p>
      )}
      {realmDiscussion && paged && region.state === 'ready' && (
        <div key={`entry-${reading.key}`} className="flex min-w-0 flex-wrap items-center gap-3 empty:hidden">
          <CommunityEntryPanel
            entry={region.entry}
            subject={subject}
            locale={locale}
            review={false}
            placeId={currentContext.place.id}
            {...(returnTo ? { returnTo } : {})}
            retryHref={retryHref}
          />
          <FollowTarget targetId={subject.id} panelTarget={subject.label} />
        </div>
      )}
      {region.state === 'loading' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.subject_community_loading({}, options)}
        </p>
      )}
      {region.state === 'closed' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.platform_closed_message({}, options)}
        </p>
      )}
      {region.state === 'expired' && (
        <div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">
            {m.subject_community_frontier_expired({}, options)}
          </p>
          {following.active ? (
            <Button type="button" variant="link" onClick={() => following.load()}>
              {m.subject_relation_restart({}, options)}
            </Button>
          ) : (
            <a data-slot="community-restart" className={actionClass} href={links.restart}>
              {m.subject_relation_restart({}, options)}
            </a>
          )}
        </div>
      )}
      {region.state === 'unavailable' && (
        <div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">
            {m.subject_section_failed({}, options)}
          </p>
          {following.active ? (
            <Button type="button" variant="link" onClick={() => following.load(following.cursor)}>
              {m.subject_section_retry({}, options)}
            </Button>
          ) : (
            <a data-slot="retry" className={actionClass} href={retryHref}>
              {m.subject_section_retry({}, options)}
            </a>
          )}
        </div>
      )}
      {empty && (
        <div role="status" className="space-y-2 text-sm text-muted-foreground">
          <p>
            {next
              ? m.subject_community_continue({}, options)
              : subjectReviews && (following.active ? following.cursor : region.request?.cursor)
                ? m.subject_book_review_end({}, options)
                : editionCriterionOnly
                  ? m.literary_edition_cited_reviews_empty({}, options)
                  : subjectReviews && (following.active || region.request?.reviewQuery)
                    ? m.search_no_results({}, options)
                    : review
                      ? m.subject_reviews_empty({}, options)
                      : m.subject_threads_empty({}, options)}
          </p>
        </div>
      )}
      {threads.length > 0 && (
        <FeedRows key={reading.key} data-feed-has-next={!compact && next !== null}>
          {rows.map(({ thread, key }) => {
            const threadHref = threadLocation(
              locale,
              thread,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              returnTo,
            );
            const reader = community?.reader ?? null;
            return (
              <SubjectCommunityInteractions
                key={key}
                review={review}
                details={review ? <SubjectCommunityPreview kind={kind} thread={thread} locale={locale} /> : null}
                compact={compact}
                thread={thread}
                subject={subject}
                locale={locale}
                href={threadHref}
                contextId={community?.contextId ?? null}
                reader={viewerActionsCurrent ? reader : null}
                source={community?.sourceKey ?? community?.now ?? ''}
                reactionsAsOf={reactionsAsOf}
                {...(refreshAdvice ? { refreshAdvice } : {})}
                {...(verification ? { verification } : {})}
                {...(preparedTransport ? { preparedTransport } : {})}
                {...(preparedWatch ? { preparedWatch } : {})}
              >
                {(actions, menu) =>
                  review ? (
                    <li key={key} data-row-key={key} className="min-w-0">
                      <SubjectReviewRow
                        menu={menu}
                        followReader={
                          reading.available && !updatingReading && signedIn
                            ? {
                                viewerId: reader,
                                isCurrent: reader ? reading.privateActionsCurrent : reading.isCurrent,
                              }
                            : undefined
                        }
                        thread={thread}
                        author={authors?.[thread.authorId]}
                        peers={authors}
                        href={threadHref}
                        locale={locale}
                        now={now}
                        actions={actions}
                        headingLevel={rowHeadingLevel}
                      />
                    </li>
                  ) : (
                    <FeedCard
                      key={key}
                      data-row-key={key}
                      headingLevel={rowHeadingLevel}
                      title={thread.title || m.threads_untitled({}, options)}
                      href={threadHref}
                      context={(heading) => (
                        <>
                          <FeedCardHeader menu={menu}>
                            <CommunityByline
                              author={authors?.[thread.authorId]}
                              peers={authors}
                              licence={thread.licence}
                              createdAt={thread.publishedAt ?? thread.createdAt}
                              now={now}
                              locale={locale}
                            />
                          </FeedCardHeader>
                          <div className="mt-1">{heading}</div>
                        </>
                      )}
                      preview={
                        <div className="min-w-0 space-y-3">
                          <CommunityPostPreview
                            thread={thread}
                            locale={locale}
                            now={now}
                            href={threadHref}
                            retryHref={retryHref}
                          />
                          <SubjectCommunityPreview kind={kind} thread={thread} locale={locale} />
                        </div>
                      }
                      actions={actions}
                    />
                  )
                }
              </SubjectCommunityInteractions>
            );
          })}
        </FeedRows>
      )}
      {region.state === 'ready' && !realmDiscussion && !hasInvitation && (
        <CommunityEntryPanel
          entry={region.entry}
          subject={subject}
          locale={locale}
          review={review}
          placeId={region.context.place.id}
          {...(returnTo ? { returnTo } : {})}
          retryHref={retryHref}
        />
      )}
      {pager(longPage)}
      {subjectReviews && !following.active && !paged && (next || rows.length < threads.length) && (
        <a
          className={cn(actionClass, 'ui-touch-target gap-1')}
          href={href}
          onClick={(event) => followReviewLink(router, true, event)}
        >
          {literary ? m.subject_book_more_reviews({}, options) : m.work_reviews_more({}, options)}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </a>
      )}
      {next && !following.active && !paged && empty && !subjectReviews && (
        <a data-slot="community-next" className={actionClass} href={href}>
          {m.subject_community_more({}, options)}
        </a>
      )}
    </>
  );
}
