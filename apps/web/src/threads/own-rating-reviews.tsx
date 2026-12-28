import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useRouter } from '@tanstack/react-router';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { dismissMenuForNavigation, Menu } from '@rezics/ui/menu';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useReviewMenuHost } from '../features/pages/review-menu';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { threadLocation } from './thread-href';
import { readOwnRatingReviews } from './review-vote-read';
import { citationScore } from './review-rating-display';
import { ReviewPageControls, useReviewPage } from './review-page';
import type { OwnWorkReview } from './own-work-reviews';

type Props = {
  subjectId: string;
  questionId?: string;
  locale: string;
  returnTo?: string | undefined;
  onVisit?: () => void;
};

export function OwnRatingReviews(props: Props) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject) return null;
  return (
    <OwnReviewMenu
      key={JSON.stringify([session.subject, props.subjectId, props.questionId, props.locale, props.returnTo])}
      {...props}
      reader={session.subject}
    />
  );
}

export function WrittenRating({ review, locale }: { review: OwnWorkReview; locale: string }) {
  if (!review.citation) return null;
  const value =
    citationScore(review.citation, undefined, locale) ??
    m.discussion_provenance_details_rating_units({
      units: new Intl.NumberFormat(locale).format(review.citation.units),
    });
  return (
    <span className="text-sm tabular-nums text-muted-foreground">
      {m.thread_provenance_rating()} · {value}
    </span>
  );
}

function OwnReviewMenu(props: Props & { reader: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = props.questionId ? m.review_rating_find_links() : m.thread_review_mine();
  return (
    <Menu
      title={label}
      closeOnNavigation
      onOpenChange={setOpen}
      trigger={
        <Button
          ref={trigger}
          data-own-reviews=""
          aria-label={label}
          type="button"
          variant={props.questionId ? 'outline' : 'ghost'}
          className={cn('ui-control h-auto min-h-10 max-w-full whitespace-normal', props.questionId && 'mt-4')}
        >
          {label}
        </Button>
      }
      content={() => open && <OwnReviewPage {...props} label={label} trigger={trigger} />}
    />
  );
}

function OwnReviewPage({
  subjectId,
  questionId,
  locale,
  reader,
  returnTo,
  label,
  trigger,
  onVisit,
}: Props & { reader: string; label: string; trigger: RefObject<HTMLButtonElement | null> }) {
  const router = useRouter({ warn: false });
  const panel = useReviewMenuHost();
  const firstResult = useRef(true);
  const destination = useCallback(
    (thread: OwnWorkReview) =>
      threadLocation(locale, thread, undefined, undefined, undefined, undefined, undefined, returnTo),
    [locale, returnTo],
  );
  const visit = useCallback(
    (thread: OwnWorkReview) => {
      if (!dismissMenuForNavigation(panel.current)) return;
      onVisit?.();
      const href = destination(thread);
      if (router) void router.navigate({ href });
      else window.location.assign(href);
    },
    [panel, onVisit, destination, router],
  );
  const reviews = useReviewPage(
    true,
    useCallback(
      (cursor, signal) =>
        readOwnRatingReviews({
          data: {
            expectedReader: reader,
            subjectId,
            ...(questionId ? { questionId } : {}),
            ...(cursor ? { cursor } : {}),
          },
          signal,
        }),
      [reader, subjectId, questionId],
    ),
  );
  const page = reviews.page;
  useEffect(() => {
    if (!firstResult.current || !page) return;
    firstResult.current = false;
    // A later window cannot establish that this is the only review. An outside dismissal retires this choice.
    if (page.next !== null || page.incomplete || page.rows.length !== 1) return;
    const focused = document.activeElement;
    if (
      focused === trigger.current ||
      focused === document.body ||
      panel.current?.closest('[role="dialog"]')?.contains(focused)
    )
      visit(page.rows[0]!);
  }, [page, panel, trigger, visit]);

  const rows = page?.rows ?? [];
  const place = (row: (typeof rows)[number]) =>
    row.placeId === PAGE_GLOBAL_CONTEXT ? m.review_rating_global() : (row.realm ?? m.realm_resource_label());
  const peers = identityPeers(
    rows,
    (row) => row.placeId,
    (row) => [place(row)],
  );
  return (
    <div ref={panel} className="min-w-0 max-w-sm space-y-2" aria-busy={reviews.pending}>
      {rows.length ? (
        <ul className="ui-menu-list divide-y">
          {rows.map((thread) => (
            <li key={thread.id}>
              <a
                className="ui-menu-row"
                href={destination(thread)}
                data-menu-navigation-selection=""
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey
                  )
                    return;
                  event.preventDefault();
                  visit(thread);
                }}
              >
                <span className="grid min-w-0 gap-1">
                  <bdi>{thread.title ?? m.thread_review_existing()}</bdi>
                  <span className="flex flex-wrap gap-x-3 font-normal text-muted-foreground">
                    <bdi>
                      {place(thread)}
                      {peers.has(thread.placeId) && (
                        <code dir="ltr" className="ms-1 text-xs">
                          {shortenIdentifier(thread.placeId, peers.get(thread.placeId))}
                        </code>
                      )}
                    </bdi>
                    <WrittenRating review={thread} locale={locale} />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {page && !rows.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          {page.next
            ? m.public_read_sparse()
            : reviews.first
              ? m.entitlements_page_empty()
              : questionId
                ? m.review_rating_no_links()
                : m.thread_review_mine_empty()}
        </p>
      ) : null}
      <ReviewPageControls {...reviews} label={label} />
    </div>
  );
}
