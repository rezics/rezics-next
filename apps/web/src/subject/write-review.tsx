import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { readMyRealmsPageForReview } from '../community/realm-actions';
import type { RealmLink } from '../community/realm-page-model';
import { m } from '../paraglide/messages.js';
import { subjectPublicationHref } from '../features/pages/subject-community-navigation';
import {
  beginReviewEntryRead,
  cancelReviewEntryRead,
  expectedReviewReader,
  finishReviewEntryRead,
  sameReviewReader,
  reviewEntryReadIsCurrent,
  reviewEntryVisitIsCurrent,
  useWriteReviewVisit,
  type ReviewEntryReadTicket,
} from './write-review-lifetime';

export const REALM_PAGE_LIMIT = 20;

type RealmReadState =
  | { state: 'idle' }
  | { state: 'loading'; cursor?: string }
  | { state: 'failed'; cursor?: string; expired: boolean }
  | { state: 'ready'; later: boolean; realms: RealmLink[]; next: string | null };
function WriteReviewVisitView({
  visit,
  navigate,
}: {
  navigate: (href: string) => void;
  visit: ReturnType<typeof useWriteReviewVisit>;
}) {
  const panel = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [realms, setRealms] = useState<RealmReadState>({ state: 'idle' });
  const pending = useRef<ReviewEntryReadTicket | null>(null);

  function openChooser() {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    setExpanded(true);
    if (realms.state === 'idle') void readRealms(undefined);
  }

  async function readRealms(cursor: string | undefined) {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    // The paging button disappears while its replacement page is loading.
    if (expanded) heading.current?.focus();
    if (pending.current) cancelReviewEntryRead(pending.current);
    const ticket = beginReviewEntryRead(visit);
    if (!ticket) {
      setRealms({ state: 'failed', ...(cursor === undefined ? {} : { cursor }), expired: false });
      return;
    }
    pending.current = ticket;
    setRealms({ state: 'loading', ...(cursor === undefined ? {} : { cursor }) });
    try {
      const expected = await expectedReviewReader(ticket.visit);
      if (!reviewEntryReadIsCurrent(ticket)) return;
      const result = await readMyRealmsPageForReview({
        data: { expected, ...(cursor ? { cursor } : {}) },
        signal: ticket.controller.signal,
      });
      if (!reviewEntryReadIsCurrent(ticket)) return;
      if (result.kind !== 'ready' || !result.page.signedIn || !sameReviewReader(expected, result.provenance)) {
        setRealms({ state: 'failed', ...(cursor === undefined ? {} : { cursor }), expired: false });
      } else if (result.page.cursorExpired) {
        setRealms({ state: 'failed', ...(cursor === undefined ? {} : { cursor }), expired: true });
      } else {
        setRealms({
          state: 'ready',
          later: cursor !== undefined,
          realms: result.page.realms.slice(0, REALM_PAGE_LIMIT),
          next: result.page.next,
        });
      }
    } catch {
      if (reviewEntryReadIsCurrent(ticket))
        setRealms({ state: 'failed', ...(cursor === undefined ? {} : { cursor }), expired: false });
    } finally {
      finishReviewEntryRead(ticket);
      if (pending.current === ticket) pending.current = null;
    }
  }

  function choosePlace(placeId: string) {
    const { locale, subjectId, returnTo } = visit.target;
    const href = subjectPublicationHref({
      locale,
      subjectId,
      placeId,
      kind: 'review',
      ...(returnTo ? { returnTo } : {}),
    });
    // Going through the router lets the current draft block the change, including a pending publication.
    if (placeId !== visit.target.placeId && reviewEntryVisitIsCurrent(visit)) navigate(href);
  }

  const expiredRealmCursor = realms.state === 'failed' && realms.expired;

  if (!visit.ready) return <p role="alert">{m.thread_review_unavailable()}</p>;

  return (
    <div
      className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [overflow-wrap:anywhere]"
      onKeyDown={(event) => {
        if (expanded && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          setExpanded(false);
          toggle.current?.focus();
        }
      }}
    >
      <Button
        ref={toggle}
        aria-controls={expanded ? panel : undefined}
        type="button"
        variant="link"
        size="sm"
        className="ui-control-sm px-1"
        onClick={expanded ? () => setExpanded(false) : openChooser}
        aria-expanded={expanded}
      >
        {m.thread_review_change_place()}
      </Button>
      {expanded ? (
        <div id={panel} className="min-w-0 basis-full space-y-4 border-t border-border pt-4">
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            aria-current={visit.target.placeId === PAGE_GLOBAL_CONTEXT ? 'true' : undefined}
            disabled={visit.target.placeId === PAGE_GLOBAL_CONTEXT}
            onClick={() => choosePlace(PAGE_GLOBAL_CONTEXT)}
          >
            {m.rating_population_source_global()}
          </Button>
          <section aria-labelledby="review-realm-heading" className="min-w-0 space-y-3">
            <h3
              ref={heading}
              tabIndex={-1}
              id="review-realm-heading"
              className="scroll-mt-24 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
            >
              {m.thread_review_choose_realm()}
            </h3>
            {realms.state === 'idle' || realms.state === 'loading' ? (
              <p role="status" className="text-sm text-muted-foreground">
                {m.thread_review_realms_loading()}
              </p>
            ) : null}
            {realms.state === 'failed' ? (
              <div className="space-y-2">
                <p role="alert">
                  {expiredRealmCursor ? m.thread_review_cursor_expired() : m.thread_review_unavailable()}
                </p>
                {expiredRealmCursor ? (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => void readRealms(undefined)}>
                    {m.thread_review_restart()}
                  </Button>
                ) : (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => void readRealms(realms.cursor)}>
                    {m.subject_view_retry()}
                  </Button>
                )}
              </div>
            ) : null}
            {realms.state === 'ready' && realms.realms.length === 0 ? (
              <p role="status" className="text-sm text-muted-foreground">
                {realms.next ? m.public_account_realms_more() : m.thread_review_no_realms()}
              </p>
            ) : null}
            {realms.state === 'ready' && realms.realms.length > 0 ? (
              <ul className="grid min-w-0 gap-2 sm:grid-cols-2" aria-label={m.thread_review_choose_realm()}>
                {realms.realms.map((realm) => (
                  <li key={realm.realmId} className="min-w-0">
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control w-full justify-start text-start"
                      aria-current={visit.target.placeId === realm.realmId ? 'true' : undefined}
                      disabled={visit.target.placeId === realm.realmId}
                      onClick={() => choosePlace(realm.realmId)}
                    >
                      <span dir="auto" className="block min-w-0 max-w-full">
                        {realm.name}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {realms.state === 'ready' && (realms.next || realms.later) ? (
              <div className="flex min-w-0 flex-wrap gap-2">
                {realms.later && (
                  <Button className="ui-control" type="button" variant="ghost" onClick={() => void readRealms(undefined)}>
                    {m.thread_review_restart()}
                  </Button>
                )}
                {realms.next && (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => void readRealms(realms.next!)}>
                    {m.realms_more()}
                  </Button>
                )}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

type ReviewDestinationProps = {
  subjectId: string;
  subjectTitle: string;
  placeId: string;
  locale: string;
  returnTo?: string | undefined;
};

export function ReviewDestination(props: ReviewDestinationProps) {
  const router = useRouter({ warn: false });
  if (!router) return null;
  return <ReviewPlaceChooser {...props} navigate={(href) => void router.navigate({ href })} />;
}

export function ReviewPlaceChooser({
  subjectId,
  subjectTitle,
  placeId,
  locale,
  returnTo,
  navigate,
}: ReviewDestinationProps & { navigate: (href: string) => void }) {
  const visit = useWriteReviewVisit({ subjectId, subjectTitle, placeId, locale, ...(returnTo ? { returnTo } : {}) });
  return <WriteReviewVisitView key={visit.id} visit={visit} navigate={navigate} />;
}
