import { useEffect, useId, useRef, type MouseEvent } from 'react';
import { useSparseNavigation } from '../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useRouter } from '@tanstack/react-router';
import { CalendarCheck } from 'lucide-react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { MyRealmsCurrentRowView } from './my-realms-current/states';
import { MyRealmsLeaveReview } from './my-realms-current/review';
import type { MyRealmsCurrentController, MyRealmsCurrentRow } from './my-realms-current/contract';
import type { MyRealmsPage } from './realm-page-model';
import type { MyRealmsMovement, MyRealmsNavigation } from './my-realms-caller';
import './realm-discovery/memberships.css';

function membershipDate(row: MyRealmsCurrentRow, format: Intl.DateTimeFormat) {
  const membership = row.current.viewer.membership;
  if (membership.state !== 'member') return null;
  const date = new Date(membership.since);
  if (!Number.isFinite(date.getTime())) return null;
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-5 text-muted-foreground">
      <CalendarCheck aria-hidden="true" className="size-3.5" />
      <time dateTime={membership.since}>{m.rw_directory_joined_on({ date: format.format(date) })}</time>
    </p>
  );
}

/** One admitted inventory window; membership alone supplies no current entry authority. */
export function MyRealmsPageView({
  page,
  navigation,
  onMove,
  onOpen,
  focusContinuation,
  currentController,
}: {
  page: MyRealmsPage;
  navigation?: MyRealmsNavigation | undefined;
  onOpen?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
  onMove?: (kind: MyRealmsMovement, cursor: string | null, trigger?: HTMLElement) => boolean;
  focusContinuation?: (() => boolean) | undefined;
  currentController?: MyRealmsCurrentController | undefined;
}) {
  const router = useRouter();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const attemptedFocus = useRef(false);
  const leaveTrigger = useRef<{
    element: HTMLButtonElement;
    page: MyRealmsPage;
    row: MyRealmsCurrentRow;
  } | null>(null);
  const review = currentController?.review;
  const { pending, cycle } = useSparseNavigation({
    turn: navigation?.turn,
    cursor: navigation?.current ?? null,
    prior: navigation?.trail.prior,
    next: onMove && navigation?.turn && !page.realms.length && !review ? page.next : null,
    replace: (cursor) => {
      if (!onMove?.('replace', cursor)) return;
      void router.navigate({ to: '/realms', search: { cursor }, replace: true, resetScroll: false });
    },
  });
  const next = cycle ? null : page.next;
  const format = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' });

  useEffect(() => {
    const opener = leaveTrigger.current;
    if (!review || !opener || opener.page !== page || opener.row !== review.row) leaveTrigger.current = null;
  }, [page, review]);

  useEffect(() => {
    if (pending || attemptedFocus.current || !focusContinuation) return;
    attemptedFocus.current = true;
    if (focusContinuation()) heading.current?.focus();
  }, [focusContinuation, pending]);

  return (
    <article data-slot="my-realms-page" className="w-full min-w-0 max-w-4xl text-foreground [overflow-wrap:anywhere]">
      <section aria-labelledby={headingId} className="space-y-5">
        <header className="pt-1">
          <PageHeading id={headingId} ref={heading} data-history-return-heading tabIndex={-1}>
            {m.realms_heading()}
          </PageHeading>
        </header>
        {page.realms.length ? (
          <ul aria-labelledby={headingId} className="divide-y divide-border border-t border-border">
            {page.realms.map((realm) => (
              <li key={realm.realmId} className="min-w-0 py-5">
                <MyRealmsCurrentRowView
                  date={membershipDate(realm, format)}
                  row={realm}
                  onOpen={onOpen}
                  controller={currentController}
                  reviewId={`${headingId}-leave-review`}
                  review={
                    currentController && review?.row.realmId === realm.realmId ? (
                      <MyRealmsLeaveReview
                        controller={currentController}
                        id={`${headingId}-leave-review`}
                        onDismiss={() => {
                          const opener = leaveTrigger.current;
                          leaveTrigger.current = null;
                          if (
                            currentController.ready &&
                            opener?.page === page &&
                            opener.row === review.row &&
                            opener.element.isConnected
                          )
                            opener.element.focus({ preventScroll: true });
                        }}
                      />
                    ) : undefined
                  }
                  onLeaveSelect={(trigger) => {
                    leaveTrigger.current = { element: trigger, page, row: realm };
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="border-t border-border py-6 leading-relaxed text-muted-foreground">
            {pending
              ? m.thread_review_realms_loading()
              : cycle
                ? m.realm_shelf_unavailable()
                : page.next
                  ? m.realm_list_details_sparse_page_empty()
                  : m.realms_empty()}
          </p>
        )}
        {!pending && (
          <VisitedPageNavigation
            section={m.realms_heading()}
            current={navigation?.current}
            offered={next}
            trail={navigation?.trail}
            href={(cursor) => router.buildLocation({ to: '/realms', search: cursor ? { cursor } : {} }).publicHref}
            onMove={({ trigger, keyboard }, cursor, kind) => {
              if (onMove && !onMove(kind, cursor ?? null, keyboard ? trigger : undefined)) return;
              void router.navigate({ to: '/realms', search: cursor ? { cursor } : {} });
            }}
          />
        )}
      </section>
    </article>
  );
}
