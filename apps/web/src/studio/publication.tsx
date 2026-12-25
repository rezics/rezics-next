import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { fullDateTime } from '../threads/byline-time';
import { ExactVersionDetails } from './revisions';
import { bookTocRows } from './book-toc';
import { bookDocumentCopy } from './book-document-copy';
import type { HostedOwnedBook } from './hosted-contract';
import { PublicationChapter } from './publication-chapter';
import { BookPublicationSelection } from './book-publication-selection';
import type { StudioController, StudioState } from './controller';
import {
  ArticlePublicationOutcome,
  ArticlePublicationReview,
  type ArticlePublicationPresentation,
} from './publication-body';
import type { PublicationReview } from './contract';

export function WithdrawalDetails({ revision, locale }: { revision: string; locale: Locale }) {
  const options = { locale };
  return (
    <div className="studio-stack">
      <NativeDisclosure label={m.studio_book_history_current_release({}, options)}>
        {m.studio_withdraw_release({ revision }, options)}
      </NativeDisclosure>
      <p>{m.arc_activate_withdraw_opening({}, options)}</p>
      <p>{m.studio_withdraw_discovery({}, options)}</p>
      <p>{m.studio_withdraw_drafts({}, options)}</p>
      <p>{m.studio_withdraw_history({}, options)}</p>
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
  const [inspection, setInspection] = useState<{ review: PublicationReview; occurrenceId: string } | null>(null);
  const includesPosts = review?.target.kind === 'book' && review.entries.some(({ document }) => 'postId' in document);
  const needsConfirmation =
    !!withdrawal || review?.target.kind !== 'book' || review.notices.length > 0 || includesPosts;
  const outlineId = useId();
  const inspectedRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (inspection) inspectedRow.current?.scrollIntoView?.({ block: 'start' });
  }, [inspection]);
  const reviewTitles = new Map(review?.entries.map((entry) => [entry.occurrenceId, entry.title] as const));
  const locale = getLocale();
  const options = { locale };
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
    setInspection(null);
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
  const blocked = Boolean(state.busy) || unresolved;
  const unsaved = selected?.dirty || selected?.snapshotPending || selected?.invalid || selected?.uploading;
  const book = Boolean(state.structure);
  const hasChapters = state.structure?.placements.some((row) => row.target.kind === 'chapter');
  const readback = state.published?.readbackSelection;
  const showingArticle = !book && Boolean(review || readback);
  const privateOpening = controller.input.profile.kind === 'book' && controller.input.profile.manuscript === 'draft';
  let hasTarget = false;
  try {
    hasTarget = Boolean(controller.publicationTarget());
  } catch {
    /* The organizer presents an invalid structure. */
  }
  if (controller.input.publicationUnavailableReason)
    return (
      <section className="studio-stack" aria-label={m.studio_release_region({}, options)}>
        <h2>{m.own_drafts_publish({}, options)}</h2>
        <p>{controller.input.publicationUnavailableReason}</p>
      </section>
    );
  return (
    <section className="studio-stack" aria-label={m.studio_release_region({}, options)}>
      <div className={showingArticle ? 'sr-only' : 'studio-section-heading'}>
        <h2 ref={reviewHeading} tabIndex={book && review ? -1 : undefined} className="scroll-mt-20">
          {book && review ? controller.input.title : m.own_drafts_publish({}, options)}
        </h2>
        {book && review && !withdrawal ? (
          <span>
            {(plural.select(review.entries.length) === 'one'
              ? m.studio_release_selected_one
              : m.studio_release_selected_other)({ count: numbers.format(review.entries.length) }, options)}
          </span>
        ) : null}
      </div>
      {state.published && !state.published.readbackSelection ? (
        <div>
          <p role="status">
            {state.published.state === 'withdrawn'
              ? m.studio_withdraw_done({}, options)
              : m.studio_workspace_published({}, options)}
          </p>
          {releaseLinks}
          <NativeDisclosure label={m.catalogue_technical_details({}, options)}>
            {state.published.state === 'withdrawn'
              ? m.studio_withdraw_receipt({ revision: state.published.revision }, options)
              : m.studio_release_receipt({ revision: state.published.revision }, options)}
          </NativeDisclosure>
        </div>
      ) : null}
      {!withdrawal && !review && !readback ? (
        <p className="studio-help">
          {book ? m.studio_release_book_help({}, options) : m.studio_release_article_help({}, options)}
        </p>
      ) : null}
      {privateOpening ? <p className="studio-help">{bookDocumentCopy[locale].opening}</p> : null}
      {book && !review && hasChapters ? (
        <BookPublicationSelection
          controller={controller}
          state={state}
          owner={bookOwner}
          manuscriptHref={manuscriptHref}
        />
      ) : null}
      {unsaved ? <p>{m.studio_release_save_first({}, options)}</p> : null}
      {book && !review && !hasTarget ? (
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
          <h3>{withdrawal ? m.studio_withdraw_heading({}, options) : m.studio_release_review_heading({}, options)}</h3>
          {withdrawal ? (
            <WithdrawalDetails revision={withdrawal.revision} locale={locale} />
          ) : (
            <p>
              {review.expectedPublicationRevision
                ? m.studio_release_advances({}, options)
                : m.studio_release_first({}, options)}
            </p>
          )}
          {review.target.kind === 'book' ? (
            <NativeDisclosure label={m.studio_book_structure_version({}, options)}>
              {m.studio_release_structure_revision({ revision: review.target.structureRevision }, options)}
            </NativeDisclosure>
          ) : null}
          {review.bookOutline && !withdrawal ? (
            <section aria-label={m.studio_release_frozen_outline({}, options)}>
              <h4 className="font-semibold">{m.studio_release_frozen_outline({}, options)}</h4>
              <ol className="studio-review-entries">
                {bookTocRows({ ...review.bookOutline, canOrganize: false }).map(({ placement, depth }, index) => {
                  const expanded = inspection?.review === review && inspection.occurrenceId === placement.occurrenceId;
                  const title = reviewTitles.get(placement.occurrenceId);
                  return (
                    <li
                      ref={expanded ? inspectedRow : undefined}
                      className="min-w-0 scroll-mt-20 wrap-anywhere"
                      key={placement.occurrenceId}
                      style={{ marginInlineStart: `${Math.min(depth, 8) * 0.75}rem` }}
                    >
                      <strong id={outlineId + index}>{placement.title}</strong>
                      {placement.target.kind === 'chapter' ? (
                        <>
                          {title && title !== placement.title ? <p>{title}</p> : null}
                          {bookOwner ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="ui-control ms-2"
                              disabled={blocked}
                              aria-expanded={expanded}
                              aria-describedby={outlineId + index}
                              onClick={() =>
                                setInspection(expanded ? null : { review, occurrenceId: placement.occurrenceId })
                              }
                            >
                              {expanded
                                ? m.studio_workspace_preview_close({}, options)
                                : m.studio_book_history_inspect({}, options)}
                            </Button>
                          ) : null}
                          {expanded && bookOwner ? (
                            <PublicationChapter
                              owner={bookOwner}
                              controller={controller}
                              scope={review}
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
          {needsConfirmation ? (
            <label className="studio-confirm" htmlFor={confirmationId}>
              <Checkbox
                id={confirmationId}
                checked={confirmed}
                disabled={blocked || expired}
                onCheckedChange={(checked) => setConfirmed(checked)}
              />
              <span>
                {withdrawal
                  ? m.studio_withdraw_confirm({}, options)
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
      {!withdrawal && (!readback || hasTarget) ? (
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
      {state.published?.readbackSelection ? <ArticlePublicationOutcome state={state} /> : null}
      {!state.published ? releaseLinks : null}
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
                <p className="studio-break">{m.studio_release_revision({ revision: publication.revision }, options)}</p>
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
