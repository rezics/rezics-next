import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ReviewCopyResult, ReviewWriting } from '../threads/local-writing-draft';
import { ExistingReviewNotice } from '../threads/write-prompts';
import { readSubjectPublicationPage } from '../threads/reads';
import { readMyRealmsPageForReview } from '../community/realm-actions';
import { realmChoiceReferences } from '../community/realm-place';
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
  | { state: 'ready'; realms: RealmLink[]; next: string | null; continued: boolean };
type Destination = { id: string; name: string; href: string; reference?: string | undefined };
type PlaceCheck = {
  destination: Destination;
  visibility?: 'public' | 'protected' | undefined;
  state: 'checking' | 'failed' | 'ready' | 'existing';
  existingId?: string;
  copy?: ReviewCopyResult;
};
function WriteReviewVisitView({
  visit,
  onChoosing,
  writing,
  navigate,
}: {
  navigate: (href: string) => void;
  onChoosing?: ((state: { saved: string | null } | null) => void) | undefined;
  writing?: RefObject<ReviewWriting | null> | undefined;
  visit: ReturnType<typeof useWriteReviewVisit>;
}) {
  const panel = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [realms, setRealms] = useState<RealmReadState>({ state: 'idle' });
  const pending = useRef<ReviewEntryReadTicket | null>(null);

  const [check, setCheck] = useState<PlaceCheck | null>(null);
  const checkHeading = useRef<HTMLHeadingElement>(null);
  const checked = useRef<PlaceCheck | null>(null);
  const saved = check?.copy === 'saved' ? check.destination.name : null;
  useLayoutEffect(() => {
    if (!expanded || !onChoosing) return;
    onChoosing({ saved });
    return () => onChoosing(null);
  }, [expanded, saved, onChoosing]);
  function show(next: PlaceCheck | null) {
    checked.current = next;
    setCheck(next);
  }
  useLayoutEffect(() => {
    if (!check || check.copy === 'saved' || !reviewEntryVisitIsCurrent(visit)) return;
    checkHeading.current?.focus({ preventScroll: true });
    checkHeading.current?.scrollIntoView?.({ block: 'nearest' });
  }, [check, visit]);

  function closeChooser() {
    if (check && pending.current) {
      cancelReviewEntryRead(pending.current);
      pending.current = null;
    }
    show(null);
    setExpanded(false);
    toggle.current?.focus();
  }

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
          realms: result.page.realms.slice(0, REALM_PAGE_LIMIT),
          next: result.page.next,
          continued: cursor !== undefined,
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

  async function checkPlace(destination: Destination) {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    const ticket = beginReviewEntryRead(visit);
    if (!ticket) return;
    pending.current = ticket;
    show({ destination, state: 'checking' });
    try {
      const { subjectId } = visit.target;
      const reader = visit.snapshot.subject;
      if (!reader) throw new Error('Missing reviewer');
      // This is advice for a local copy. The route and the publish command still check admission.
      const page = await readSubjectPublicationPage({
        data: { expectedReaderSubject: reader, subjectId, placeId: destination.id, kind: 'review' },
        signal: ticket.controller.signal,
      });
      if (!reviewEntryReadIsCurrent(ticket)) return;
      if (
        page.readerSubject !== reader ||
        page.publication.kind !== 'review' ||
        page.publication.subjectId !== subjectId ||
        page.publication.placeId !== destination.id ||
        page.place.id !== destination.id ||
        !writing?.current
      )
        throw new Error('Review destination changed');
      if (!writing.current.hasWriting) {
        show(null);
        navigate(destination.href);
        return;
      }
      const name = page.place.kind === 'realm' ? page.place.title : m.subject_discussion_global();
      const visibility = page.place.kind === 'realm' ? page.place.visibility : undefined;
      if (page.existingReview?.placeId === destination.id) {
        show({ destination: { ...destination, name }, visibility, state: 'existing', existingId: page.existingReview.id });
        return;
      }
      show({ destination: { ...destination, name }, visibility, state: 'ready' });
    } catch {
      if (reviewEntryReadIsCurrent(ticket)) show({ destination, state: 'failed' });
    } finally {
      finishReviewEntryRead(ticket);
      if (pending.current === ticket) pending.current = null;
    }
  }

  const references = realmChoiceReferences(realms.state === 'ready' ? realms.realms : []);

  function choosePlace(placeId: string, name: string) {
    const { locale, subjectId, returnTo } = visit.target;
    if (placeId === visit.target.placeId || !reviewEntryVisitIsCurrent(visit)) return;
    const href = subjectPublicationHref({
      locale,
      subjectId,
      placeId,
      kind: 'review',
      ...(returnTo ? { returnTo } : {}),
    });
    if (writing) void checkPlace({ id: placeId, name, href, reference: references.get(placeId) });
    else navigate(href);
  }

  function openReview(choice: PlaceCheck, copy: boolean) {
    if (
      choice !== checked.current ||
      choice.state !== 'ready' ||
      !reviewEntryVisitIsCurrent(visit) ||
      !writing?.current
    )
      return;
    if (copy) {
      const result = writing.current.copy(choice.destination.id);
      show({ ...choice, copy: result });
      if (result !== 'saved') return;
    }
    navigate(choice.destination.href);
  }

  const expiredRealmCursor = realms.state === 'failed' && realms.expired;

  if (!visit.ready) return <p role="alert">{m.thread_review_unavailable()}</p>;

  return (
    <div
      className="contents"
      onKeyDown={(event) => {
        if (expanded && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          closeChooser();
        }
      }}
    >
      <Button
        ref={toggle}
        aria-controls={expanded ? panel : undefined}
        type="button"
        variant="link"
        size="sm"
        className="ui-control px-1"
        onClick={expanded ? closeChooser : openChooser}
        aria-expanded={expanded}
      >
        {m.thread_review_change_place()}
      </Button>
      {expanded ? (
        <div id={panel} className="@container min-w-0 basis-full space-y-3 border-y border-border py-3 wrap-anywhere">
          {check ? (
            <div className="space-y-3 font-normal">
              <h2
                ref={checkHeading}
                tabIndex={-1}
                className="scroll-mt-24 scroll-mb-48 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
              >
                {m.thread_review_target({ place: check.destination.name })}
                {check.destination.reference && (
                  <bdi className="ms-2 text-sm font-normal text-muted-foreground">{check.destination.reference}</bdi>
                )}
                {check.visibility && (
                  <span className="ms-2 text-sm font-normal">
                    {check.visibility === 'protected' ? m.realm_setup_protected() : m.realm_setup_public()}
                  </span>
                )}
              </h2>
              {check.state === 'checking' ? (
                <p role="status">{m.thread_review_checking()}</p>
              ) : check.state === 'failed' ? (
                <p role="alert">{m.thread_review_blocked()}</p>
              ) : check.existingId ? (
                <ExistingReviewNotice reviewId={check.existingId} returnTo={visit.target.returnTo} />
              ) : check.copy === 'saved' ? (
                <p role="status">{m.thread_review_copy_saved({ place: check.destination.name })}</p>
              ) : check.copy ? (
                <p role="alert">
                  {check.copy === 'occupied'
                    ? m.thread_review_copy_occupied()
                    : check.copy === 'storage'
                      ? m.thread_draft_storage_error()
                      : check.copy === 'limit'
                        ? m.thread_draft_limit()
                        : check.copy === 'attachments'
                          ? m.thread_review_copy_attachments()
                          : m.thread_review_copy_wait()}
                </p>
              ) : (
                <p>{m.thread_review_copy_help()}</p>
              )}
              <div className="flex min-w-0 flex-wrap gap-2">
                {check.state === 'failed' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                    onClick={() => void checkPlace(check.destination)}
                  >
                    {m.subject_view_retry()}
                  </Button>
                )}
                {check.state === 'ready' && (
                  <>
                    {check.copy !== 'occupied' && check.copy !== 'attachments' && (
                      <Button
                        type="button"
                        className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                        onClick={() => openReview(check, check.copy !== 'saved')}
                      >
                        {check.copy === 'saved' ? m.thread_review_open() : m.thread_review_copy_continue()}
                      </Button>
                    )}
                    {check.copy !== 'saved' && (
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                        onClick={() => openReview(check, false)}
                      >
                        {m.thread_review_skip_copy()}
                      </Button>
                    )}
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                  onClick={closeChooser}
                >
                  {m.thread_authoring_stay()}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {visit.target.placeId !== PAGE_GLOBAL_CONTEXT && (
                <Button
                  className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                  type="button"
                  variant="outline"
                  onClick={() => choosePlace(PAGE_GLOBAL_CONTEXT, m.subject_discussion_global())}
                >
                  {m.subject_discussion_global()}
                </Button>
              )}
              <section aria-labelledby="review-realm-heading" className="min-w-0 space-y-3">
                <h2
                  ref={heading}
                  tabIndex={-1}
                  id="review-realm-heading"
                  className="scroll-mt-32 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {m.thread_review_choose_realm()}
                </h2>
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
                    {!expiredRealmCursor && (
                      <Button
                        className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                        type="button"
                        variant="outline"
                        onClick={() => void readRealms(realms.cursor)}
                      >
                        {m.subject_view_retry()}
                      </Button>
                    )}
                  </div>
                ) : null}
                {realms.state === 'ready' && realms.realms.length === 0 ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {realms.next
                      ? m.public_account_realms_more()
                      : realms.continued
                        ? m.thread_review_realms_end()
                        : m.thread_review_no_realms()}
                  </p>
                ) : null}
                {realms.state === 'ready' && realms.realms.length > 0 ? (
                  <ul className="grid min-w-0 gap-2 @sm:grid-cols-2" aria-label={m.thread_review_choose_realm()}>
                    {realms.realms.map((realm) => (
                      <li key={realm.realmId} className="min-w-0">
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control h-auto min-h-11 w-full justify-start text-start whitespace-normal wrap-anywhere"
                          aria-current={visit.target.placeId === realm.realmId ? 'true' : undefined}
                          disabled={visit.target.placeId === realm.realmId}
                          onClick={() => choosePlace(realm.realmId, realm.name)}
                        >
                          <span className="min-w-0">
                            <bdi>{realm.name}</bdi>
                            {references.has(realm.realmId) && (
                              <bdi className="block text-xs font-normal text-muted-foreground">
                                {references.get(realm.realmId)}
                              </bdi>
                            )}
                          </span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex flex-wrap gap-2 empty:hidden">
                  {realms.state === 'ready' && realms.next && (
                    <Button
                      className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                      type="button"
                      variant="outline"
                      onClick={() => void readRealms(realms.next!)}
                    >
                      {m.realms_more()}
                    </Button>
                  )}
                  {((realms.state === 'ready' && realms.continued) ||
                    (realms.state === 'failed' && (realms.cursor || expiredRealmCursor))) && (
                    <Button
                      className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                      type="button"
                      variant="outline"
                      onClick={() => void readRealms(undefined)}
                    >
                      {expiredRealmCursor ? m.thread_review_restart() : m.realms_first_page()}
                    </Button>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

type ReviewDestinationProps = {
  onChoosing?: ((state: { saved: string | null } | null) => void) | undefined;
  writing?: RefObject<ReviewWriting | null> | undefined;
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
  writing,
  onChoosing,
}: ReviewDestinationProps & { navigate: (href: string) => void }) {
  const visit = useWriteReviewVisit({ subjectId, subjectTitle, placeId, locale, ...(returnTo ? { returnTo } : {}) });
  return (
    <WriteReviewVisitView key={visit.id} visit={visit} navigate={navigate} writing={writing} onChoosing={onChoosing} />
  );
}
