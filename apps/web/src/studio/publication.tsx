import { ResourceIdentifier } from '../resource-identifier';
import { titleCopy } from './manuscript-title-copy';
import { RevisionReference } from './version-reference';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref, type Locale } from '../paraglide/runtime.js';
import { fullDateTime } from '../threads/byline-time';
import { ExactVersionDetails } from './revisions';
import { bookTocRows, chapterNumbers } from './book-toc';
import { bookDocumentCopy } from './book-document-copy';
import type { HostedOwnedBook } from './hosted-contract';
import { hostedOwnerBookHref } from './hosted-inventory';
import { manuscriptCopy } from './manuscript-editor-copy';
import { bookReleaseCopy } from './book-release-copy';
import {
  ChapterActions,
  ChapterNotes,
  PublicationChapter,
  releaseChapters,
  publicationPeers,
  useChapterInspection,
  versionLabel,
} from './publication-chapter';
import { gamebookReleaseCopy } from './gamebook-release-copy';
import { HostedPublicationPointLink } from './hosted-publication-point-link';
import { BookPublicationSelection } from './book-publication-selection';
import type { StudioController, StudioState } from './controller';
import {
  ArticlePublicationOutcome,
  ArticlePublicationReview,
  type ArticlePublicationPresentation,
} from './publication-body';
import { sameBookDocument, type PublicationReview, type PublicationTarget, type WithdrawalOpening } from './contract';

export function SupersededRelease({
  owner,
  revision,
  locale,
  bookHref,
}: {
  owner: HostedOwnedBook;
  revision: string;
  locale: Locale;
  bookHref?: string | undefined;
}) {
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    alert.current?.focus();
  }, []);
  return (
    <div className="studio-stack">
      <p role="alert" tabIndex={-1} ref={alert} className="scroll-mt-24 max-w-prose outline-offset-4">
        {bookReleaseCopy[locale].replaced}
      </p>
      <a
        className={buttonVariants({ variant: 'outline', className: 'ui-control w-fit' })}
        href={bookHref ?? localizeHref(hostedOwnerBookHref(owner.item, owner.viewer), { locale })}
      >
        {manuscriptCopy[locale].openBook}
      </a>
      <NativeDisclosure label={m.catalogue_technical_details({}, { locale })}>
        <RevisionReference value={revision} locale={locale} message={m.studio_book_history_release_title} full />
      </NativeDisclosure>
    </div>
  );
}

export function withdrawalConfirmation(opening: WithdrawalOpening | undefined, locale: Locale) {
  const title = opening?.publishedTitle;
  return title
    ? bookReleaseCopy[locale].withdrawNamed.replace('{title}', () => title)
    : m.studio_withdraw_confirm({}, { locale });
}

export function WithdrawalBook({
  opening,
  catalogueId,
  revision,
  locale,
}: {
  opening: WithdrawalOpening;
  catalogueId: string;
  revision: string;
  locale: Locale;
}) {
  const { publishedTitle, draftTitle } = opening;
  const release = m.studio_book_history_current_release({}, { locale });
  return (
    <div className="min-w-0 space-y-1 wrap-anywhere">
      {publishedTitle ? (
        <>
          <p className="studio-help">{m.studio_books_published({}, { locale })}</p>
          <h3 className="text-xl font-semibold">
            <bdi>{publishedTitle}</bdi>
          </h3>
        </>
      ) : (
        <>
          <p role="status">{bookReleaseCopy[locale].withdrawalTitleUnavailable}</p>
          <p className="studio-action-row">
            {titleCopy[locale].bookId}
            <ResourceIdentifier value={catalogueId} label={titleCopy[locale].bookId} locale={locale} />
          </p>
        </>
      )}
      {draftTitle && draftTitle !== publishedTitle ? (
        <p className="studio-help">
          {m.studio_revision_current({}, { locale })} · <bdi>{draftTitle}</bdi>
        </p>
      ) : null}
      <p className="studio-action-row font-semibold">
        {release}
        <ResourceIdentifier value={revision} label={release} locale={locale} />
      </p>
    </div>
  );
}

export function WithdrawalDetails({ revision, locale }: { revision?: string | undefined; locale: Locale }) {
  const options = { locale };
  return (
    <div className="studio-stack">
      <p>{m.arc_activate_withdraw_opening({}, options)}</p>
      <p>{m.studio_withdraw_discovery({}, options)}</p>
      <p>{m.studio_withdraw_drafts({}, options)}</p>
      <p>{m.studio_withdraw_history({}, options)}</p>
      {revision ? (
        <NativeDisclosure label={m.catalogue_technical_details({}, options)}>
          <RevisionReference value={revision} locale={locale} message={m.studio_withdraw_release} full />
        </NativeDisclosure>
      ) : null}
    </div>
  );
}

function PublicationEntries({ entries }: Pick<PublicationReview, 'entries'>) {
  return (
    <ol className="studio-review-entries">
      {entries.map((entry) => (
        <li key={entry.occurrenceId ?? entry.document.revisionId}>
          <strong>{entry.title}</strong>
          <ExactVersionDetails exact={entry.document} />
        </li>
      ))}
    </ol>
  );
}

export function StudioPublication({
  controller,
  state,
  articlePresentation,
  bookOwner,
  manuscriptHref,
  releaseLinks,
}: {
  controller: StudioController;
  state: StudioState;
  manuscriptHref?: string | undefined;
  bookOwner?: HostedOwnedBook | undefined;
  releaseLinks?: ReactNode;
  /** Supply only labels already admitted for the exact review; this callback performs no reads. */
  articlePresentation?: (review: PublicationReview) => ArticlePublicationPresentation;
}) {
  const review = state.review;
  const withdrawal = review?.withdrawal;
  const inspect = useChapterInspection(review);
  const includesPosts = review?.target.kind === 'book' && review.entries.some(({ document }) => 'postId' in document);
  const current = state.currentBookPublication;
  const published = releaseChapters(current);
  const comparing =
    review?.target.kind === 'book' &&
    current?.state === 'published' &&
    current.revision === review.expectedPublicationRevision;
  const entry = review?.target.kind === 'book' ? review.target.gamebookEntryId : undefined;
  const previousStart = comparing && !entry && !withdrawal ? current.gamebookEntryId : undefined;
  const stopsGamebook = !!previousStart;
  const sourceRows =
    bookOwner && review?.bookOutline && state.structure && !withdrawal ? bookTocRows(state.structure) : [];
  const sourcePositions = chapterNumbers(sourceRows);
  const sourcePeers = publicationPeers(sourceRows, true);
  const reviewedRows =
    review?.bookOutline && !withdrawal ? bookTocRows({ ...review.bookOutline, canOrganize: false }) : [];
  const reviewPeers = bookOwner ? publicationPeers(reviewedRows) : undefined;
  const included = new Map(review?.entries.map((entry, index) => [entry.occurrenceId, index + 1]));
  const previousPositions = new Map(current?.entries.map((entry, index) => [entry.occurrenceId, index + 1]));
  const omitted = comparing && !withdrawal ? current.entries.filter((entry) => !included.has(entry.occurrenceId)) : [];
  const needsConfirmation =
    stopsGamebook ||
    omitted.length > 0 ||
    !!withdrawal ||
    review?.target.kind !== 'book' ||
    review.notices.length > 0 ||
    includesPosts;
  const outlineId = useId();
  const reviewTitles = new Map(review?.entries.map((entry) => [entry.occurrenceId, entry.title] as const));
  const locale = getLocale();
  const options = { locale };
  const copy = bookReleaseCopy[locale];
  const plural = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);
  const chapterCount = (count: number) =>
    (plural.select(count) === 'one' ? m.studio_release_chapters_one : m.studio_release_chapters_other)(
      { count: numbers.format(count) },
      options,
    );
  const articleCount = (count: number) =>
    (plural.select(count) === 'one' ? m.studio_release_articles_one : m.studio_release_articles_other)(
      { count: numbers.format(count) },
      options,
    );
  const [confirmed, setConfirmed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const confirmationId = useId();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const releaseTrigger = useRef<HTMLButtonElement>(null);
  const withdrawalTrigger = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (review?.target.kind === 'book') {
      reviewHeading.current?.focus({ preventScroll: true });
      reviewHeading.current?.scrollIntoView?.({ block: 'start' });
    } else if (!review && returnTo.current) {
      returnTo.current.focus();
      returnTo.current = null;
    }
  }, [review]);
  useEffect(() => {
    setConfirmed(false);
    setNow(Date.now());
    if (!review || review.authority === 'local') return;
    const delay = Math.max(0, Date.parse(review.expiresAt) - Date.now());
    // One local expiry timer, without network polling or background work.
    const timer = window.setTimeout(
      () => {
        setNow(Date.now());
        setConfirmed(false);
      },
      Math.min(delay, 2147483647),
    );
    return () => window.clearTimeout(timer);
  }, [review]);
  const expired = review ? review.authority !== 'local' && Date.parse(review.expiresAt) <= now : false;
  const selected = state.selected;
  const unresolved = controller.hasUnresolvedCommand();
  const [continued, setContinued] = useState<StudioState['published']>(null);
  const receipt = bookOwner && state.published && continued !== state.published;
  const publishedEntry = state.published?.gamebookEntryId;
  const interrupted = bookOwner && review && unresolved && state.issue;
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bookOwner && (interrupted || state.published)) {
      outcome.current?.focus({ preventScroll: true });
      outcome.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [interrupted, state.published, bookOwner]);
  const blocked = Boolean(state.busy) || unresolved;
  const unsaved = selected?.dirty || selected?.snapshotPending || selected?.invalid || selected?.uploading;
  const book = Boolean(state.structure);
  const hasChapters = state.structure?.placements.some((row) => row.target.kind === 'chapter');
  const readback = state.published?.readbackSelection;
  let heading: string = bookOwner ? copy.next : m.own_drafts_publish({}, options);
  if (withdrawal?.opening) heading = m.studio_withdraw_heading({}, options);
  else if (receipt && state.published?.state === 'withdrawn') heading = m.studio_release_region({}, options);
  else if (book && (review || receipt)) heading = controller.input.title;
  const showingArticle = !book && Boolean(review || readback);
  const privateOpening = controller.input.profile.kind === 'book' && controller.input.profile.manuscript === 'draft';
  const serial = bookOwner?.item.threadId === null && !privateOpening && current?.state === 'published' && hasChapters;
  let target: PublicationTarget | null = null;
  try {
    target = controller.publicationTarget();
  } catch {
    /* The organizer presents an invalid structure. */
  }
  const hasTarget = Boolean(target);
  // Keep the consequences beside the action even when the affected rows are many screens away.
  const proposal = review ? (comparing && !withdrawal ? review.target : null) : target;
  let impact: ReactNode;
  if (serial && proposal?.kind === 'book') {
    const versions = new Map(proposal.chapters.map((chapter) => [chapter.occurrenceId, chapter.document]));
    const removed = review
      ? omitted
      : current.entries.filter((entry) => !entry.occurrenceId || !versions.has(entry.occurrenceId));
    const changed = current.entries.filter((entry) => {
      const next = entry.occurrenceId && versions.get(entry.occurrenceId);
      return next && !sameBookDocument(entry.document, next);
    });
    if (removed.length || changed.length) {
      impact = (
        <ul className="space-y-1 wrap-anywhere">
          {(
            [
              [copy.removed, removed],
              [copy.replaces, changed],
            ] as const
          ).map(([label, rows]) =>
            rows.length ? (
              <li key={label}>
                {label} · <strong>{chapterCount(rows.length)}</strong>
                {rows.length === 1 ? (
                  <>
                    {' '}
                    · <bdi>{rows[0]!.title}</bdi>
                  </>
                ) : null}
              </li>
            ) : null,
          )}
        </ul>
      );
    }
  }
  if (bookOwner && state.issue?.replacedPublicationId)
    return (
      <section className="studio-stack" aria-label={m.studio_release_region({}, options)}>
        <SupersededRelease
          owner={bookOwner}
          revision={state.issue.replacedPublicationId}
          locale={locale}
          bookHref={manuscriptHref}
        />
      </section>
    );
  if (controller.input.publicationUnavailableReason)
    return (
      <section className="studio-stack" aria-label={m.studio_release_region({}, options)}>
        <h2>{m.own_drafts_publish({}, options)}</h2>
        <p>{controller.input.publicationUnavailableReason}</p>
      </section>
    );
  return (
    <section className="studio-stack" aria-label={m.studio_release_region({}, options)}>
      <div className={showingArticle || receipt ? 'sr-only' : 'studio-section-heading'}>
        <h2 ref={reviewHeading} tabIndex={book && (review || bookOwner) ? -1 : undefined} className="scroll-mt-20">
          {heading}
        </h2>
        {book && review && !withdrawal ? (
          <span>
            {(plural.select(review.entries.length) === 'one'
              ? m.studio_release_selected_one
              : m.studio_release_selected_other)({ count: numbers.format(review.entries.length) }, options)}
          </span>
        ) : null}
      </div>
      {state.published && !state.published.readbackSelection && (!bookOwner || receipt) ? (
        <div className="studio-stack">
          <div
            ref={outcome}
            role="status"
            tabIndex={-1}
            className="scroll-mt-24 w-fit text-lg font-semibold outline-offset-4"
          >
            {state.published.state === 'withdrawn'
              ? m.studio_withdraw_done({}, options)
              : m.studio_workspace_published({}, options)}
          </div>
          {publishedEntry ? (
            <p className="wrap-anywhere">
              {gamebookReleaseCopy[locale].entry} ·{' '}
              <strong>
                {previousPositions.get(publishedEntry)?.toLocaleString(locale)}. {published.get(publishedEntry)?.title}
              </strong>
            </p>
          ) : null}
          {state.published.state === 'withdrawn' ? <p>{m.studio_withdraw_drafts({}, options)}</p> : releaseLinks}
          <NativeDisclosure label={m.catalogue_technical_details({}, options)}>
            <RevisionReference
              full
              message={state.published.state === 'withdrawn' ? m.studio_withdraw_receipt : m.studio_release_receipt}
              value={state.published.revision}
              locale={options.locale}
            />
          </NativeDisclosure>
        </div>
      ) : null}
      {!review && !readback && !receipt && serial ? (
        <div className="studio-stack">
          {controller.input.canPublish && !blocked && !unsaved ? (
            <HostedPublicationPointLink owner={bookOwner} locale={locale} />
          ) : null}
          <div>
            <h3 className="font-semibold">{copy.whole}</h3>
            <p className="studio-help">{copy.selection}</p>
          </div>
        </div>
      ) : !review && !readback && !receipt ? (
        <p className="studio-help">
          {bookOwner
            ? copy.choose
            : book
              ? m.studio_release_book_help({}, options)
              : m.studio_release_article_help({}, options)}
        </p>
      ) : null}
      {bookOwner && current?.state === 'withdrawn' && !receipt && !review ? (
        <p>{m.studio_withdraw_done({}, options)}</p>
      ) : null}
      {privateOpening ? <p className="studio-help">{bookDocumentCopy[locale].opening}</p> : null}
      {book && !review && !receipt && hasChapters ? (
        <BookPublicationSelection
          controller={controller}
          state={state}
          owner={bookOwner}
          manuscriptHref={manuscriptHref}
        />
      ) : null}
      {unsaved ? <p>{m.studio_release_save_first({}, options)}</p> : null}
      {book && !review && !receipt && !hasTarget && !(bookOwner && hasChapters) ? (
        <p>{hasChapters ? m.studio_release_select_chapters({}, options) : m.studio_book_outline_empty({}, options)}</p>
      ) : null}
      {review?.authority === 'local' && review.target.kind === 'article' && review.articleSnapshot ? (
        <ArticlePublicationReview
          controller={controller}
          state={state}
          review={review}
          presentation={articlePresentation?.(review)}
        />
      ) : review ? (
        <section
          className="studio-release-review"
          aria-label={withdrawal ? m.studio_withdraw_heading({}, options) : m.studio_release_review_label({}, options)}
        >
          {interrupted ? (
            <div role="alert" ref={outcome} tabIndex={-1} className="studio-stack scroll-mt-24 outline-offset-4">
              <p>{copy.interrupted}</p>
              <Button
                type="button"
                className="ui-control w-fit"
                disabled={Boolean(state.operation)}
                onClick={() => void controller.retry()}
              >
                {m.studio_workspace_retry({}, options)}
              </Button>
            </div>
          ) : null}
          {withdrawal?.opening && review.target.kind === 'book' ? (
            <WithdrawalBook
              opening={withdrawal.opening}
              catalogueId={review.target.catalogueId}
              revision={withdrawal.revision}
              locale={locale}
            />
          ) : (
            <h3>
              {withdrawal ? m.studio_withdraw_heading({}, options) : m.studio_release_review_heading({}, options)}
            </h3>
          )}
          {entry ? (
            <p className="wrap-anywhere">
              {gamebookReleaseCopy[locale].entry} ·{' '}
              <strong>
                {included.get(entry)?.toLocaleString(locale)}. {reviewTitles.get(entry)}
              </strong>
            </p>
          ) : null}
          {withdrawal && comparing ? (
            <section>
              {!withdrawal.opening ? (
                <h4 className="font-semibold">{m.studio_book_history_current_release({}, options)}</h4>
              ) : null}
              <ol className="list-decimal ps-5 wrap-anywhere">
                {current.entries.map((entry) => (
                  <li key={entry.occurrenceId}>{entry.title}</li>
                ))}
              </ol>
            </section>
          ) : null}
          {withdrawal ? (
            <WithdrawalDetails revision={withdrawal.opening ? undefined : withdrawal.revision} locale={locale} />
          ) : bookOwner ? null : (
            <p>
              {review.expectedPublicationRevision
                ? m.studio_release_advances({}, options)
                : m.studio_release_first({}, options)}
            </p>
          )}
          {review.bookOutline && !withdrawal ? (
            <section aria-label={m.studio_release_frozen_outline({}, options)}>
              {!bookOwner ? (
                <h4 className="font-semibold">{m.studio_release_frozen_outline({}, options)}</h4>
              ) : review.entries.some(
                  (entry) =>
                    entry.occurrenceId && sourcePositions.get(entry.occurrenceId) !== included.get(entry.occurrenceId),
                ) ? (
                <h4 className="studio-help mb-2">{copy.next}</h4>
              ) : null}
              <ol className="studio-review-entries">
                {reviewedRows.map(({ placement, depth }, index) => {
                  const inspection = inspect(placement.occurrenceId);
                  const position = included.get(placement.occurrenceId);
                  const sourcePeer = sourcePeers.get(placement.occurrenceId);
                  const peer =
                    reviewPeers?.get(placement.occurrenceId) ??
                    (sourcePeer && !included.has(sourcePeer.occurrenceId)
                      ? { ...sourcePeer, outside: true }
                      : undefined);
                  const previous = comparing ? published.get(placement.occurrenceId) : undefined;
                  const sourcePosition = sourcePositions.get(placement.occurrenceId);
                  const title = reviewTitles.get(placement.occurrenceId);
                  return (
                    <li
                      ref={inspection.row}
                      className="min-w-0 scroll-mt-20 wrap-anywhere"
                      key={placement.occurrenceId}
                      style={{ marginInlineStart: `${Math.min(depth, 8) * 0.75}rem` }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <div id={outlineId + index} className="min-w-0">
                          {bookOwner && placement.target.kind === 'chapter' ? (
                            <span>{position?.toLocaleString(locale)}. </span>
                          ) : null}
                          <strong>{placement.title}</strong>
                          {sourcePosition && (sourcePosition !== position || peer?.outside) ? (
                            <p className="studio-help">
                              {m.studio_book_outline_heading({}, options)} · {numbers.format(sourcePosition)}
                            </p>
                          ) : null}
                          {placement.target.kind === 'chapter' ? (
                            <ChapterNotes
                              document={placement.target.document}
                              peer={peer}
                              start={entry === placement.occurrenceId ? copy.start : undefined}
                              version={comparing ? versionLabel(previous, placement.target.document) : undefined}
                            />
                          ) : null}
                        </div>
                        {placement.target.kind === 'chapter' ? (
                          <>
                            {title && title !== placement.title ? <p>{title}</p> : null}
                            {bookOwner ? (
                              <ChapterActions
                                document={placement.target.document}
                                previous={previous}
                                peer={peer}
                                inspection={inspection}
                                disabled={blocked}
                                description={outlineId + index}
                              />
                            ) : null}
                          </>
                        ) : null}
                      </div>
                      {placement.target.kind === 'chapter' ? (
                        <>
                          {inspection.preview && bookOwner ? (
                            <PublicationChapter
                              owner={bookOwner}
                              controller={controller}
                              scope={review}
                              previous={previous}
                              comparison={
                                inspection.preview === 'pair' && peer && position
                                  ? {
                                      peer,
                                      position: peer.outside && sourcePosition ? sourcePosition : position,
                                      title: placement.title,
                                    }
                                  : undefined
                              }
                              manuscriptHref={blocked ? undefined : manuscriptHref}
                              occurrenceId={placement.occurrenceId}
                              document={placement.target.document}
                            />
                          ) : !bookOwner ? (
                            <ExactVersionDetails exact={placement.target.document} />
                          ) : null}
                        </>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : review.entries.length ? (
            <PublicationEntries entries={review.entries} />
          ) : null}
          {omitted.length ? (
            <section className="border-t pt-3">
              <h4 className="font-semibold">{copy.removed}</h4>
              <ol className="list-decimal ps-5 wrap-anywhere">
                {omitted.map((entry) => (
                  <li key={entry.occurrenceId} value={previousPositions.get(entry.occurrenceId)}>
                    {entry.title}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {review.target.kind === 'book' && !withdrawal ? (
            <NativeDisclosure label={m.studio_book_structure_version({}, options)}>
              <RevisionReference
                full
                message={m.studio_release_structure_revision}
                value={review.target.structureRevision}
                locale={options.locale}
              />
            </NativeDisclosure>
          ) : null}
          {review.entries.some(({ document }) => 'documentId' in document) ? (
            <p>{bookDocumentCopy[locale].release}</p>
          ) : null}
          {includesPosts ? <p>{bookDocumentCopy[locale].posts}</p> : null}
          {review.notices.map((notice, index) => (
            <p key={index}>{notice}</p>
          ))}
          {review.authority !== 'local' ? (
            <p className="studio-help">
              <time dateTime={review.expiresAt}>
                {m.studio_release_expires({ expiresAt: fullDateTime(review.expiresAt, locale) }, options)}
              </time>
            </p>
          ) : null}
          {expired ? <p role="status">{m.studio_release_expired({}, options)}</p> : null}
          {impact}
          {previousStart ? (
            <div id={confirmationId + '-impact'} className="grid gap-1 border-s-2 border-foreground ps-3 wrap-anywhere">
              <strong>{gamebookReleaseCopy[locale].ordinary}</strong>
              <p>
                {copy.previousStart} ·{' '}
                {published.get(previousStart) ? (
                  <bdi>
                    {previousPositions.get(previousStart)?.toLocaleString(locale)}.{' '}
                    {published.get(previousStart)?.title}
                  </bdi>
                ) : (
                  m.studio_book_chapter_unavailable({}, options)
                )}
              </p>
              <p>{copy.readingOnlyEffect}</p>
            </div>
          ) : null}
          {needsConfirmation ? (
            <label className="studio-confirm" htmlFor={confirmationId}>
              <Checkbox
                id={confirmationId}
                aria-describedby={stopsGamebook ? confirmationId + '-impact' : undefined}
                checked={confirmed}
                disabled={blocked || expired}
                onCheckedChange={(checked) => setConfirmed(checked)}
              />
              <span className={withdrawal?.opening ? 'min-w-0 wrap-anywhere' : undefined}>
                {withdrawal
                  ? withdrawalConfirmation(withdrawal.opening, locale)
                  : stopsGamebook
                    ? copy.confirmReadingOnly
                    : review.authority === 'local'
                      ? m.studio_account_confirm({}, options)
                      : m.studio_release_confirm({}, options)}
              </span>
            </label>
          ) : null}
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              variant={withdrawal ? 'destructive' : 'default'}
              disabled={(needsConfirmation && !confirmed) || blocked || expired || Boolean(unsaved)}
              onClick={() => void controller.publish()}
            >
              {withdrawal
                ? m.studio_withdraw_action({}, options)
                : book
                  ? m.studio_release_publish_chapters({}, options)
                  : m.studio_release_publish_article({}, options)}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={blocked}
              onClick={() => {
                if (book) returnTo.current = withdrawal ? withdrawalTrigger.current : releaseTrigger.current;
                controller.cancelReview();
              }}
            >
              {m.library_collection_move_cancel_review({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      {!review && !receipt && !readback ? impact : null}
      <div className={bookOwner ? 'studio-action-row' : 'contents'}>
        {receipt ? (
          <Button
            className="ui-control w-fit"
            type="button"
            variant="outline"
            onClick={() => {
              setContinued(state.published);
              requestAnimationFrame(() => reviewHeading.current?.focus());
            }}
          >
            {copy.next}
          </Button>
        ) : null}
        {!receipt && !withdrawal && (!readback || hasTarget) ? (
          <Button
            type="button"
            ref={releaseTrigger}
            className="ui-control text-start"
            variant={review ? 'outline' : 'default'}
            disabled={blocked || privateOpening || !hasTarget || Boolean(unsaved) || !controller.input.canPublish}
            onClick={() => void controller.reviewPublication()}
          >
            {review ? m.studio_release_refresh({}, options) : m.studio_release_review({}, options)}
          </Button>
        ) : null}
        {controller.canWithdrawBook() && (!review || withdrawal) ? (
          <Button
            ref={withdrawalTrigger}
            className="ui-control"
            type="button"
            variant="outline"
            disabled={blocked || Boolean(unsaved)}
            onClick={() => void controller.reviewWithdrawal()}
          >
            {withdrawal ? m.studio_release_refresh({}, options) : m.studio_withdraw_review({}, options)}
          </Button>
        ) : null}
      </div>
      {state.published?.readbackSelection ? <ArticlePublicationOutcome state={state} /> : null}
      {(!state.published || (bookOwner && !receipt)) && !review ? releaseLinks : null}
      <details className="studio-publication-history">
        <NativeDisclosureSummary>{m.studio_release_history({}, options)}</NativeDisclosureSummary>
        {state.publications.items.length ? (
          <ol className="studio-history-list">
            {state.publications.items.map((publication) => (
              <li key={`${publication.publicationId}:${publication.revision}`}>
                <h3>
                  {publication.state === 'withdrawn'
                    ? m.studio_release_withdrawn_snapshot({}, options)
                    : m.studio_release_published_snapshot({}, options)}
                </h3>
                <p>
                  {publication.publishedAt ? (
                    <>
                      <time dateTime={publication.publishedAt} title={publication.publishedAt}>
                        {fullDateTime(publication.publishedAt, locale)}
                      </time>{' '}
                      ·{' '}
                    </>
                  ) : null}
                  {book ? chapterCount(publication.entries.length) : articleCount(publication.entries.length)}
                </p>
                <p className="studio-break">
                  <RevisionReference
                    message={m.studio_release_revision}
                    value={publication.revision}
                    locale={options.locale}
                  />
                </p>
                {publication.entries.length ? (
                  <details>
                    <NativeDisclosureSummary>{m.studio_release_included({}, options)}</NativeDisclosureSummary>
                    <PublicationEntries entries={publication.entries} />
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p>{m.studio_release_history_empty({}, options)}</p>
        )}
        {state.publications.nextCursor ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={blocked}
            onClick={() => void controller.loadPublications()}
          >
            {m.studio_release_next({}, options)}
          </Button>
        ) : null}
      </details>
    </section>
  );
}
