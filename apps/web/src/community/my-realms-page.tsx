import { useEffect, useId, useRef, type MouseEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { MyRealmsCurrentRowView } from './my-realms-current/states';
import { MyRealmsLeaveReview } from './my-realms-current/review';
import type { MyRealmsCurrentController, MyRealmsCurrentRow } from './my-realms-current/contract';
import type { MyRealmsPage } from './realm-page-model';
import type { MyRealmsMovement, MyRealmsNavigation } from './my-realms-caller';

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
    <article data-slot="my-realms-page" className="min-w-0 max-w-3xl text-foreground [overflow-wrap:anywhere]">
      <section aria-labelledby={headingId} className="space-y-8">
        <header className="space-y-3">
          <PageHeading id={headingId} ref={heading} data-history-return-heading tabIndex={-1}>
            {m.realms_heading()}
          </PageHeading>
          <p className="max-w-prose leading-relaxed text-muted-foreground">{m.my_realms_page_description()}</p>
        </header>
        {page.realms.length ? (
          <ul aria-labelledby={headingId} className="divide-y divide-border">
            {page.realms.map((realm) => (
              <li key={realm.realmId}>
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
          <p role="status" className="border-y border-border py-8 leading-relaxed text-muted-foreground">
            {page.next ? m.realm_list_details_sparse_page_empty() : m.realms_empty()}
          </p>
        )}
        {next || navigation?.previous !== undefined || navigation?.first ? (
          <nav aria-label={m.realms_heading()} className="flex flex-wrap gap-3 border-t border-border pt-5">
            {[
              ...(navigation?.previous !== undefined
                ? [{ kind: 'previous' as const, cursor: navigation.previous, label: m.prq_previous() }]
                : []),
              ...(navigation?.first ? [{ kind: 'first' as const, cursor: null, label: m.realms_first_page() }] : []),
              ...(next ? [{ kind: 'next' as const, cursor: next, label: m.realms_more() }] : []),
            ].map(({ kind, cursor, label }) => (
              <Button
                key={kind}
                variant="outline"
                size="sm"
                className="h-auto min-h-6 max-w-full whitespace-normal"
                nativeButton={false}
                render={
                  <Link
                    to="/realms"
                    search={cursor === null ? {} : { cursor }}
                    preload={false}
                    onClick={(event) => {
                      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                        return;
                      if (onMove && !onMove(kind, cursor, event.detail === 0 ? event.currentTarget : undefined))
                        event.preventDefault();
                    }}
                  />
                }
              >
                {label}
              </Button>
            ))}
          </nav>
        ) : null}
      </section>
    </article>
  );
}
