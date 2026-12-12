import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { readMyRealmsPageForReview } from '../community/realm-actions';
import type { RealmLink } from '../community/realm-page-model';
import { m } from '../paraglide/messages.js';
import { SignInPrompt } from '../threads/write-prompts';
import { subjectPublicationHref } from '../features/pages/subject-community-navigation';
import {
  beginReviewEntryRead,
  cancelReviewEntryRead,
  claimReviewEntryNavigation,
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
  | { state: 'ready'; realms: RealmLink[]; next: string | null };
function WriteReviewVisitView({
  visit,
  prominent,
  change,
}: {
  change?: { placeId: string; navigate: (href: string) => void };
  visit: ReturnType<typeof useWriteReviewVisit>;
  prominent: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [realms, setRealms] = useState<RealmReadState>({ state: 'idle' });
  const pending = useRef<ReviewEntryReadTicket | null>(null);

  function openChooser() {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    setExpanded(true);
    if (realms.state === 'idle') void readRealms(undefined);
  }

  async function readRealms(cursor: string | undefined) {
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
        setRealms({ state: 'ready', realms: result.page.realms.slice(0, REALM_PAGE_LIMIT), next: result.page.next });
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
    if (change) {
      // Going through the router lets the current draft block the change, including a pending publication.
      if (placeId !== change.placeId && reviewEntryVisitIsCurrent(visit)) change.navigate(href);
      return;
    }
    if (claimReviewEntryNavigation(visit)) window.location.assign(href);
  }

  const expiredRealmCursor = realms.state === 'failed' && realms.expired;

  if (!visit.ready) return <p role="alert">{m.thread_review_unavailable()}</p>;

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
      <Button
        type="button"
        variant={change ? 'link' : prominent ? 'default' : 'outline'}
        className={
          change
            ? 'h-auto min-h-9 px-1 py-1 whitespace-normal text-sm'
            : prominent
              ? 'mx-auto h-auto min-h-11 max-w-full whitespace-normal'
              : 'h-auto min-h-7 max-w-full whitespace-normal'
        }
        onClick={expanded ? () => setExpanded(false) : openChooser}
        aria-expanded={expanded}
      >
        {change ? m.thread_review_change_place() : m.thread_review_write()}
      </Button>
      {expanded ? (
        <div className="min-w-0 basis-full space-y-4 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={change?.placeId === PAGE_GLOBAL_CONTEXT}
            onClick={() => choosePlace(PAGE_GLOBAL_CONTEXT)}
          >
            {m.rating_population_source_global()}
          </Button>
          <section aria-labelledby="review-realm-heading" className="min-w-0 space-y-3">
            <h3 id="review-realm-heading" className="text-base font-semibold">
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
                  <Button type="button" variant="outline" onClick={() => void readRealms(undefined)}>
                    {m.thread_review_restart()}
                  </Button>
                ) : (
                  <Button type="button" variant="outline" onClick={() => void readRealms(realms.cursor)}>
                    {m.subject_view_retry()}
                  </Button>
                )}
              </div>
            ) : null}
            {realms.state === 'ready' && realms.realms.length === 0 ? (
              <p className="text-sm text-muted-foreground">{m.thread_review_no_realms()}</p>
            ) : null}
            {realms.state === 'ready' && realms.realms.length > 0 ? (
              <>
                <ul className="grid min-w-0 gap-2 sm:grid-cols-2" aria-label={m.thread_review_choose_realm()}>
                  {realms.realms.map((realm) => (
                    <li key={realm.realmId} className="min-w-0">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-auto min-h-7 w-full justify-start whitespace-normal text-left [overflow-wrap:anywhere]"
                        disabled={change?.placeId === realm.realmId}
                        onClick={() => choosePlace(realm.realmId)}
                      >
                        <span dir="auto" className="block min-w-0 max-w-full">
                          {realm.name}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
                {realms.next ? (
                  <Button type="button" variant="outline" onClick={() => void readRealms(realms.next!)}>
                    {m.realms_more()}
                  </Button>
                ) : null}
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

export function ReviewDestination({
  subjectId,
  subjectTitle,
  placeId,
  locale,
  returnTo,
}: {
  subjectId: string;
  subjectTitle: string;
  placeId: string;
  locale: string;
  returnTo?: string | undefined;
}) {
  const router = useRouter({ warn: false });
  const visit = useWriteReviewVisit({
    subjectId,
    subjectTitle,
    locale,
    session: 'signed-in',
    ...(returnTo ? { returnTo } : {}),
  });
  if (!router || !visit.ready) return null;
  return (
    <WriteReviewVisitView
      key={visit.id}
      visit={visit}
      prominent={false}
      change={{
        placeId,
        navigate: (href) => {
          void router.navigate({ href });
        },
      }}
    />
  );
}

export function WriteReviewAction({
  subjectId,
  subjectTitle,
  session,
  locale,
  returnTo,
  prominent = false,
}: {
  subjectId: string;
  subjectTitle: string;
  session: 'signed-in' | 'signed-out' | 'unavailable';
  locale: string;
  returnTo?: string;
  prominent?: boolean;
}) {
  const visit = useWriteReviewVisit({
    subjectId,
    subjectTitle,
    locale,
    ...(returnTo === undefined ? {} : { returnTo }),
    session,
  });
  if (session !== 'signed-in' && session !== 'signed-out') return null;
  return (
    <div id="write-review" className="scroll-mt-24">
      {session === 'signed-out' ? (
        <SignInPrompt
          compact
          returnTo={returnTo ?? `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(subjectId)}/reviews`}
          label={m.thread_review_sign_in()}
        />
      ) : (
        <WriteReviewVisitView key={visit.id} visit={visit} prominent={prominent} />
      )}
    </div>
  );
}
