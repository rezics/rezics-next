import { hostedBookHref } from '../books/reader/address';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { ManuscriptComparison } from './manuscript-editor-comparison';
import { manuscriptCopy } from './manuscript-editor-copy';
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
      pending: m.studio_withdraw_pending({}, options),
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
}: {
  catalogueId: string;
  locale: Locale;
  current: () => boolean;
}) {
  return (
    <a
      className="studio-skip"
      href={hostedBookHref(catalogueId, locale, { view: 'opening' })}
      target="_blank"
      rel="noopener"
      onClick={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      {m.rw_studio_read_chapter({ title: manuscriptCopy[locale].opening }, { locale })}
      <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
    </a>
  );
}

export function OpeningReviewContent({
  review,
  binding,
  current,
}: {
  review: OpeningReview;
  binding: ManuscriptBinding;
  current: () => boolean;
}) {
  const { base, published, action } = review;
  const { locale } = binding;
  const publicLabel = m.studio_books_published({}, { locale });
  const draftLabel = m.studio_revision_current({}, { locale });
  if (action === 'withdraw') {
    if (published) return <ManuscriptReadOnly binding={binding} view={published} current={current} />;
    // The private title identifies the author's book. Never present a pending text as the public version.
    return (
      <div className="studio-stack wrap-anywhere">
        <p>
          {draftLabel} · <strong>{base.title}</strong>
        </p>
        <div className="studio-action-row">
          <OpeningReaderLink locale={locale} catalogueId={base.catalogueId} current={current} />
          <ResourceIdentifier label={publicLabel} value={base.publishedRevisionId!} locale={locale} />
        </div>
      </div>
    );
  }
  if (!published) return <ManuscriptReadOnly binding={binding} view={base} current={current} />;
  return (
    <>
      <ManuscriptComparison source={published} head={base} locale={locale} current={current} />
      <div className="studio-comparison">
        <div className="studio-stack min-w-0">
          <p className="studio-help">{publicLabel}</p>
          <ManuscriptReadOnly binding={binding} view={published} current={current} />
        </div>
        <div className="studio-stack min-w-0">
          <p className="studio-help">{draftLabel}</p>
          <ManuscriptReadOnly binding={binding} view={base} current={current} />
        </div>
      </div>
    </>
  );
}
