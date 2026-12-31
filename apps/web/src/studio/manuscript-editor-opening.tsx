import { BookOpen } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { hostedOpeningHref } from '../books/reader/address';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { ManuscriptComparison } from './manuscript-editor-comparison';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import { ManuscriptReadOnly } from './manuscript-editor-history';
import type { ManuscriptBinding, OpeningReview } from './manuscript-editor-visit';

export function openingDecision(action: OpeningReview['action'], update: boolean, locale: Locale) {
  const copy = manuscriptCopy[locale];
  const options = { locale };
  if (action === 'discard') {
    return {
      review: m.studio_workspace_discard_review({}, options),
      confirm: m.studio_workspace_discard({}, options),
      help: copy.discardHelp,
      pending: m.studio_workspace_saving({}, options),
    };
  }
  if (action === 'withdraw') {
    return {
      review: copy.reviewWithdrawal,
      confirm: copy.withdraw,
      help: copy.withdrawHelp,
      pending: copy.withdrawPending,
    };
  }
  return {
    review: update ? copy.reviewUpdate : copy.visibility,
    confirm: update ? copy.update : copy.publish,
    help: update ? copy.updateHelp : copy.publishHelp,
    pending: m.studio_workspace_publishing({}, options),
  };
}

export function OpeningReaderLink({
  catalogueId,
  locale,
  current,
  compact = false,
}: {
  compact?: boolean;
  catalogueId: string;
  locale: Locale;
  current: () => boolean;
}) {
  return (
    <a
      className={compact ? 'ui-touch-target inline-flex items-center justify-center' : 'studio-skip'}
      href={hostedOpeningHref(catalogueId, locale)}
      target="_blank"
      rel="noopener"
      onClick={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      {compact && <BookOpen className="size-4" aria-hidden />}
      <span className={compact ? 'sr-only' : undefined}>
        {m.rw_studio_read_chapter({ title: manuscriptCopy[locale].opening }, { locale })}
      </span>
      <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
    </a>
  );
}

export function OpeningReviewContent({
  review,
  binding,
  current,
  retryDetails,
}: {
  review: OpeningReview;
  binding: ManuscriptBinding;
  current: () => boolean;
  retryDetails: (() => void) | undefined;
}) {
  const { base, published, action } = review;
  const { locale } = binding;
  const publicLabel = m.studio_books_published({}, { locale });
  const draftLabel = m.studio_revision_current({}, { locale });
  if (action === 'withdraw') {
    const copy = manuscriptCopy[locale];
    const releaseLabel = m.studio_book_history_current_release({}, { locale });
    return (
      <>
        <div className="min-w-0 wrap-anywhere">
          {published ? (
            <>
              <p className="studio-help">{publicLabel}</p>
              <h3 className="text-2xl leading-tight sm:text-3xl">{published.title}</h3>
              {published.title !== base.title ? (
                <p className="studio-help mt-2">
                  {draftLabel} · {base.title}
                </p>
              ) : null}
            </>
          ) : (
            <p role="status">{copy.unavailableTitle}</p>
          )}
        </div>
        <div className="studio-action-row">
          <OpeningReaderLink locale={locale} catalogueId={base.catalogueId} current={current} />
          <ResourceIdentifier label={copy.opening} value={base.publishedRevisionId!} locale={locale} />
        </div>
        {review.releaseId === undefined ? (
          <p className="studio-help">{copy.unavailableRelease}</p>
        ) : review.releaseId ? (
          <p className="studio-action-row">
            {releaseLabel}
            <ResourceIdentifier label={releaseLabel} value={review.releaseId} locale={locale} />
          </p>
        ) : null}
        {retryDetails && (!published || review.releaseId === undefined) ? (
          <Button className="ui-control w-fit" variant="outline" type="button" onClick={retryDetails}>
            {copy.retryDetails}
          </Button>
        ) : null}
        {published && base.openingChanged ? (
          <ManuscriptComparison source={published} head={base} locale={locale} current={current} />
        ) : null}
        <p>{copy.withdrawHelp}</p>
      </>
    );
  }
  if (!published) return <ManuscriptReadOnly binding={binding} view={base} current={current} />;
  const firstReferences = action === 'publish' && published.subjectIds.length === 0 && base.subjectIds.length > 0;
  const copy = manuscriptCopy[locale];
  return (
    <>
      {firstReferences ? (
        <div className="studio-stack min-w-0 border-b pb-4">
          <h3 className="text-base font-semibold">
            {copy.firstReferences} · {base.subjectIds.length.toLocaleString(locale)}
          </h3>
          <ManuscriptSubjects
            key={base.revisionId}
            subjectIds={base.subjectIds}
            current={current}
            locale={locale}
            publicationReview
          />
          <p>{copy.referenceLookup}</p>
          <p className="studio-help">{copy.referenceControl}</p>
        </div>
      ) : null}
      <ManuscriptComparison source={published} head={base} locale={locale} current={current} />
      <div className="studio-comparison">
        <div className="studio-stack min-w-0">
          <p className="studio-help">{publicLabel}</p>
          <ManuscriptReadOnly binding={binding} view={published} current={current} />
        </div>
        <div className="studio-stack min-w-0">
          <p className="studio-help">{draftLabel}</p>
          <ManuscriptReadOnly binding={binding} view={base} current={current} showSubjects={!firstReferences} />
        </div>
      </div>
    </>
  );
}
