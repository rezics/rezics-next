import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ReviewCopyResult, ReviewWriting } from '../threads/local-writing-draft';
import { ExistingReviewNotice } from '../threads/write-prompts';
import { readSubjectPublicationPage } from '../threads/reads';
import { readMyRealmsPageForReview } from '../community/realm-actions';
import { findJoinedRealm } from '../community/joined-realm-actions';
import { JoinedRealmLookup, type JoinedRealmLookupProps } from '../community/joined-realm-lookup';
import { realmChoiceReferences, realmReference } from '../community/realm-place';
import type { RealmLink } from '../community/realm-page-model';
import { m } from '../paraglide/messages.js';
import { firstCursorPage, nextCursorPage, type CursorPage } from '../search/visited-pages';
import { subjectPublicationHref } from '../features/pages/subject-community-navigation';
import {
  beginReviewEntryRead,
  cancelReviewEntryRead,
  expectedReviewReader,
  finishReviewEntryRead,
  reviewEntryReadIsCurrent,
  reviewEntryVisitIsCurrent,
  useWriteReviewVisit,
} from './write-review-lifetime';
import { sameReviewReader } from './review-reader';

type RealmReadState = { pages: CursorPage[] } & (
  | { state: 'idle' | 'loading' }
  | { state: 'failed'; expired: boolean }
  | { state: 'ready'; realms: readonly RealmLink[]; next: string | null }
);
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
  const [realms, setRealms] = useState<RealmReadState>(() => ({ state: 'idle', pages: firstCursorPage() }));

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

  function pauseRead() {
    if (visit.pending) cancelReviewEntryRead(visit.pending);
    if (realms.state === 'loading') setRealms({ state: 'idle', pages: realms.pages });
  }

  function closeChooser() {
    pauseRead();
    show(null);
    setExpanded(false);
    toggle.current?.focus();
  }

  function openChooser() {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    setExpanded(true);
    if (realms.state === 'idle') void readRealms(realms.pages);
  }

  async function readRealms(pages: CursorPage[], focus = true) {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    // The paging button disappears while its replacement page is loading.
    if (expanded && focus) heading.current?.focus();
    const cursor = pages.at(-1)?.cursor;
    pauseRead();
    const ticket = beginReviewEntryRead(visit);
    if (!ticket) {
      setRealms({ state: 'failed', pages, expired: false });
      return;
    }
    setRealms({ state: 'loading', pages });
    try {
      const expected = await expectedReviewReader(ticket.visit);
      if (!reviewEntryReadIsCurrent(ticket)) return;
      const result = await readMyRealmsPageForReview({
        data: { expected, ...(cursor ? { cursor } : {}) },
        signal: ticket.controller.signal,
      });
      if (!reviewEntryReadIsCurrent(ticket)) return;
      if (result.kind !== 'ready' || !result.page.signedIn || !sameReviewReader(expected, result.provenance)) {
        setRealms({ state: 'failed', pages, expired: false });
      } else if (result.page.cursorExpired) {
        setRealms({ state: 'failed', pages, expired: true });
      } else {
        setRealms({ state: 'ready', pages, realms: result.page.realms, next: result.page.next });
      }
    } catch {
      if (reviewEntryReadIsCurrent(ticket)) setRealms({ state: 'failed', pages, expired: false });
    } finally {
      finishReviewEntryRead(ticket);
    }
  }

  const readJoined: JoinedRealmLookupProps['read'] = async (query, signal) => {
    if (signal.aborted || !reviewEntryVisitIsCurrent(visit) || checked.current) return { kind: 'unavailable' };
    pauseRead();
    const ticket = beginReviewEntryRead(visit);
    if (!ticket) return { kind: 'unavailable' };
    const abort = () => cancelReviewEntryRead(ticket);
    signal.addEventListener('abort', abort, { once: true });
    try {
      const expected = await expectedReviewReader(visit);
      if (!reviewEntryReadIsCurrent(ticket)) return { kind: 'unavailable' };
      const result = await findJoinedRealm(expected, query, ticket.controller.signal);
      return reviewEntryReadIsCurrent(ticket) ? result : { kind: 'unavailable' };
    } finally {
      signal.removeEventListener('abort', abort);
      finishReviewEntryRead(ticket);
    }
  };

  async function checkPlace(destination: Destination) {
    if (!reviewEntryVisitIsCurrent(visit)) return;
    const ticket = beginReviewEntryRead(visit);
    if (!ticket) return;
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
        show({
          destination: { ...destination, name },
          visibility,
          state: 'existing',
          existingId: page.existingReview.id,
        });
        return;
      }
      show({ destination: { ...destination, name }, visibility, state: 'ready' });
    } catch {
      if (reviewEntryReadIsCurrent(ticket)) show({ destination, state: 'failed' });
    } finally {
      finishReviewEntryRead(ticket);
    }
  }

  const references = realmChoiceReferences(realms.state === 'ready' ? realms.realms : []);

  function choosePlace(placeId: string, name: string, reference = references.get(placeId)) {
    const { locale, subjectId, returnTo } = visit.target;
    if (placeId === visit.target.placeId || !reviewEntryVisitIsCurrent(visit) || checked.current) return;
    pauseRead();
    const href = subjectPublicationHref({
      locale,
      subjectId,
      placeId,
      kind: 'review',
      ...(returnTo ? { returnTo } : {}),
    });
    if (writing) void checkPlace({ id: placeId, name, href, reference });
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
  const settled = realms.state === 'ready' || realms.state === 'failed';
  const continued = !!realms.pages.at(-1)?.cursor;
  const previous = settled && !expiredRealmCursor && realms.pages.at(-2)?.cursor;
  const next = realms.state === 'ready' && realms.next ? nextCursorPage(realms.pages, realms.next) : undefined;
  const repeated = realms.state === 'ready' && !!realms.next && !next;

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
                <JoinedRealmLookup
                  enabled={continued || realms.state === 'failed' || (realms.state === 'ready' && !!realms.next)}
                  read={readJoined}
                  currentRealmId={visit.target.placeId}
                  onChoose={({ realmId, title, address }) =>
                    choosePlace(realmId, title, realmReference(realmId, address))
                  }
                  onClear={() => {
                    if (realms.state === 'idle') void readRealms(realms.pages, false);
                  }}
                >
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
                          onClick={() => void readRealms(realms.pages)}
                        >
                          {m.subject_view_retry()}
                        </Button>
                      )}
                    </div>
                  ) : null}
                  {repeated && <p role="alert">{m.thread_review_unavailable()}</p>}
                  {realms.state === 'ready' && !repeated && realms.realms.length === 0 ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      {realms.next
                        ? m.public_account_realms_more()
                        : continued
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
                    {previous && (
                      <Button
                        className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                        type="button"
                        variant="outline"
                        onClick={() => void readRealms(realms.pages.slice(0, -1))}
                      >
                        {m.realm_members_previous()}
                      </Button>
                    )}
                    {next && (
                      <Button
                        className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                        type="button"
                        variant="outline"
                        onClick={() => void readRealms(next)}
                      >
                        {m.realms_more()}
                      </Button>
                    )}
                    {settled && (continued || expiredRealmCursor || repeated) && (
                      <Button
                        className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
                        type="button"
                        variant="outline"
                        onClick={() => void readRealms(firstCursorPage())}
                      >
                        {expiredRealmCursor || repeated ? m.thread_review_restart() : m.realms_first_page()}
                      </Button>
                    )}
                  </div>
                </JoinedRealmLookup>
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
