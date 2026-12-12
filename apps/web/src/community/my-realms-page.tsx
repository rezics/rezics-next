import { useEffect, useId, useRef, type MouseEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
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

function MembershipDate({ row, format }: { row: MyRealmsCurrentRow; format: Intl.DateTimeFormat }) {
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
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const attemptedFocus = useRef(false);
  const leaveTrigger = useRef<{
    element: HTMLButtonElement;
    page: MyRealmsPage;
    row: MyRealmsCurrentRow;
  } | null>(null);
  const review = currentController?.review;
  const next = page.next;
  const format = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' });

  useEffect(() => {
    const opener = leaveTrigger.current;
    if (!review || !opener || opener.page !== page || opener.row !== review.row) leaveTrigger.current = null;
  }, [page, review]);

  useEffect(() => {
    if (attemptedFocus.current || !focusContinuation) return;
    attemptedFocus.current = true;
    if (focusContinuation()) heading.current?.focus();
  }, [focusContinuation]);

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
              <li
                key={realm.realmId}
                className={cn(
                  'min-w-0 space-y-2 py-5',
                  realm.current.actions.enter.state === 'available' && '[&_header_p]:line-clamp-3',
                )}
              >
                <MembershipDate row={realm} format={format} />
                <MyRealmsCurrentRowView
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
            {page.next ? m.realm_list_details_sparse_page_empty() : m.realms_empty()}
          </p>
        )}
        {next || navigation?.previous !== undefined || navigation?.first ? (
          <nav aria-label={m.realms_heading()} className="flex flex-wrap gap-2 border-t border-border pt-4">
            {[
              ...(navigation?.previous !== undefined
                ? [{ kind: 'previous' as const, cursor: navigation.previous, label: m.prq_previous() }]
                : []),
              ...(navigation?.first ? [{ kind: 'first' as const, cursor: null, label: m.realms_first_page() }] : []),
              ...(next ? [{ kind: 'next' as const, cursor: next, label: m.realms_more() }] : []),
            ].map(({ kind, cursor, label }) => (
              <Link
                key={kind}
                to="/realms"
                search={cursor === null ? {} : { cursor }}
                preload={false}
                className={cn(
                  buttonVariants({ variant: kind === 'next' ? 'default' : 'outline' }),
                  'h-auto min-h-11 min-w-11 max-w-full flex-auto whitespace-normal transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring sm:flex-initial',
                )}
                onClick={(event) => {
                  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                    return;
                  if (onMove && !onMove(kind, cursor, event.detail === 0 ? event.currentTarget : undefined))
                    event.preventDefault();
                }}
              >
                {label}
              </Link>
            ))}
          </nav>
        ) : null}
      </section>
    </article>
  );
}
