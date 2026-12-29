import { realmAuthorHref } from '../search/realm-author';
import { UnavailableProductLink, useLocalProductPath } from '../shell/path-link';
import { useDiscussionForm } from '../threads/discussion-form';
import { RevisionReference } from './version-reference';
import { RealmName, type RealmChoice } from '../community/realm-picker';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ResourceDetails } from '../resource-details';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { previewStudioExtension } from './draft-preview';
import { threadLocation } from '../threads/thread-href';
import { PostReadingBody } from '../threads/post-reading-body';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sameExact, type ArticleReviewSnapshot, type PublicationReview } from './contract';
import type { StudioController, StudioState } from './controller';
import { ExactVersionDetails, ExactVersionFacts } from './revisions';

const control = 'ui-control text-start';

function useDecisionFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  return heading;
}

/** Optional labels supplied for this exact review. IDs remain the command operands. */
export type ArticlePublicationPresentation = Readonly<{
  destinationLabel?: string;
  distinction?: string;
  selectedRealm?: RealmChoice;
  licenceLabel?: string;
  subjectLabels?: Readonly<Record<string, string>>;
  mediaLabels?: Readonly<Record<string, string>>;
}>;

/** This reader receives the submitted review, never the working editor or its media presentation. */
export function ArticlePublicationBody({ review, isCurrent }: { review: PublicationReview; isCurrent: () => boolean }) {
  const snapshot = review.articleSnapshot;
  if (!snapshot || review.target.kind !== 'article') return null;
  return (
    <PostReadingBody
      renderExtension={previewStudioExtension}
      document={snapshot.body}
      readerIdentity={review}
      isReaderCurrent={isCurrent}
      wideVisitKey={`studio-review:${review.target.document.postId}:${review.target.document.revisionId}`}
    />
  );
}

function ArticleDestination({
  snapshot,
  presentation,
}: {
  snapshot: ArticleReviewSnapshot;
  presentation: ArticlePublicationPresentation | undefined;
}) {
  const options = { locale: getLocale() };
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="studio-help">{m.studio_account_review_destination({}, options)}</p>
        <p className="font-medium">
          {presentation?.destinationLabel ? (
            <bdi>{presentation.destinationLabel}</bdi>
          ) : presentation?.selectedRealm ? (
            <RealmName choice={presentation.selectedRealm} />
          ) : (
            <>
              {m.studio_article_unnamed_destination({}, options)}{' '}
              <ResourceIdentifier value={snapshot.boardId} label={m.studio_account_review_destination({}, options)} />
            </>
          )}
        </p>
      </div>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="studio-help">{m.studio_account_review_licence({}, options)}</p>
        <p className="font-medium">
          <bdi>{presentation?.licenceLabel ?? snapshot.licence}</bdi>
        </p>
      </div>
    </div>
  );
}

function ArticleOperands({
  snapshot,
  presentation,
}: {
  snapshot: ArticleReviewSnapshot;
  presentation: ArticlePublicationPresentation | undefined;
}) {
  const options = { locale: getLocale() };
  if (!snapshot.subjectIds.length && !snapshot.mediaIds.length) return null;
  const groups = [
    [m.own_drafts_subjects({}, options), snapshot.subjectIds, presentation?.subjectLabels],
    [m.own_drafts_media({}, options), snapshot.mediaIds, presentation?.mediaLabels],
  ] as const;
  return (
    <ResourceDetails label={m.studio_article_references({}, options)}>
      {snapshot.mediaIds.length ? <p className="studio-help">{m.studio_article_references_help({}, options)}</p> : null}
      {groups.map(([heading, ids, labels]) =>
        ids.length ? (
          <section key={heading} className="my-3 min-w-0">
            <h5 className="font-medium">{heading}</h5>
            <ul className="space-y-2">
              {ids.map((id, index) => (
                <li key={`${index}:${id}`}>
                  {labels?.[id] !== undefined ? (
                    <p>
                      <bdi>{labels[id]}</bdi>
                    </p>
                  ) : null}
                  <ResourceIdentifier full value={id} label={heading} />
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </ResourceDetails>
  );
}

type ReviewProps = {
  controller: StudioController;
  state: StudioState;
  review: PublicationReview;
  presentation?: ArticlePublicationPresentation | undefined;
};

/** Retire even an equal-byte replacement before its disclosure or consent can paint. */
export function ArticlePublicationReview(props: ReviewProps) {
  const [visit, setVisit] = useState(() => ({ review: props.review, generation: 0 }));
  if (visit.review !== props.review) {
    setVisit({ review: props.review, generation: visit.generation + 1 });
    return null;
  }
  return <ArticlePublicationReviewVisit key={visit.generation} {...props} />;
}

function ArticlePublicationReviewVisit({ controller, state, review, presentation }: ReviewProps) {
  const localAuthorSearch = useLocalProductPath('/search/realm-author');
  const options = { locale: getLocale() };
  const heading = useDecisionFocus();
  const confirmationId = useId();
  const [consent, setConsent] = useState<{form:object | undefined} | null>(null);
  const isCurrent = useCallback(() => controller.snapshot().review === review, [controller, review]);
  const snapshot = review.articleSnapshot!;
  const labels = snapshot.licence === 'LicenseRef-rezics-terms' && presentation?.licenceLabel === undefined
    ? { ...presentation, licenceLabel: manuscriptCopy[options.locale].terms }
    : presentation;
  const sending = state.operation === 'publish';
  const unresolved = controller.hasUnresolvedCommand();
  const blocked = Boolean(state.operation) || unresolved;
  const form = useDiscussionForm({
    realmId: snapshot.realm?.id,
    accountId: snapshot.realm?.accountId ?? '',
    current: () => controller.current() && isCurrent(),
    disabled: blocked,
    promotion: true,
    externalConsent: true,
  });
  const confirmed = consent !== null && consent.form === form.observation && form.ready;
  const selected = state.selected;
  const unsaved = selected?.dirty || selected?.snapshotPending || selected?.invalid || selected?.uploading;
  const title = review.entries[0]!.title.trim() || m.own_drafts_no_title({}, options);
  return (
    <section className="studio-stack min-w-0 border-t pt-3" aria-label={m.studio_release_review_label({}, options)}>
      <header className="space-y-2 [overflow-wrap:anywhere]">
        <h3 className="sr-only">{m.studio_release_review_heading({}, options)}</h3>
        <h4 ref={heading} tabIndex={-1} className="scroll-mt-24 rounded-sm text-2xl leading-tight font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
          <bdi>{title}</bdi>
          {presentation?.distinction && <bdi className="ms-2 text-sm font-normal text-muted-foreground">{presentation.distinction}</bdi>}
        </h4>
        <p className="studio-help">{m.studio_workspace_preview_saved({}, options)}</p>
      </header>
      <section
        className="studio-native-review studio-stack min-w-0"
        aria-label={m.studio_release_article_details({}, options)}
      >
        <ArticleOperands snapshot={snapshot} presentation={presentation} />
        <div className="min-w-0 space-y-3">
          <h4 className="sr-only">{m.studio_account_review_body({}, options)}</h4>
          <ArticlePublicationBody review={review} isCurrent={isCurrent} />
        </div>
      </section>
      {review.notices.map((notice, index) => (
        <p key={index} className="[overflow-wrap:anywhere]">
          {notice}
        </p>
      ))}
      <section className="studio-stack min-w-0 border-t pt-4" aria-label={m.studio_article_decision({}, options)}>
        <h4>{m.studio_article_decision({}, options)}</h4>
        <ArticleDestination snapshot={snapshot} presentation={labels} />
        <ResourceDetails label={m.studio_revision_exact({}, options)} className="studio-technical">
          <dl>
            <IdentifierDetail label={m.studio_article_destination_id({}, options)} value={snapshot.boardId} />
            {labels?.licenceLabel !== undefined ? (
              <>
                <dt>{m.studio_article_licence_value({}, options)}</dt>
                <dd>{snapshot.licence}</dd>
              </>
            ) : null}
          </dl>
          <ExactVersionFacts exact={review.entries[0]!.document} />
        </ResourceDetails>
        {form.control}
        {sending ? (
          <p role="status">{m.studio_article_sending({}, options)}</p>
        ) : unresolved ? (
          <div className="studio-stack" role="status">
            <p className="font-medium">{m.studio_article_uncertain({}, options)}</p>
            <p>{m.studio_article_retry_help({}, options)}</p>
            {snapshot.realm ? (
              localAuthorSearch ? (
                <p>
                  {m.rfc_verify({}, options)}{' '}
                  <a
                    className="underline underline-offset-4"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={realmAuthorHref(options.locale, { realm: snapshot.realm.id, scope: 'self' })}
                  >
                    {m.my_realms_contributions({}, options)}
                  </a>
                </p>
              ) : (
                <UnavailableProductLink>{m.my_realms_contributions({}, options)}</UnavailableProductLink>
              )
            ) : null}
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={Boolean(state.operation)}
              onClick={() => void controller.retry()}
            >
              {m.studio_article_retry({}, options)}
            </Button>
          </div>
        ) : (
          <>
            <label className="studio-confirm" htmlFor={confirmationId}>
              <Checkbox
                id={confirmationId}
                checked={confirmed}
                disabled={blocked || !form.ready}
                onCheckedChange={(checked) => setConsent(checked && form.ready ? {form:form.observation} : null)}
              />
              <span>{m.studio_account_confirm({}, options)}</span>
            </label>
            {confirmed ? (
              <p role="status" className="studio-help">
                {m.studio_article_consented({}, options)}
              </p>
            ) : null}
          </>
        )}
        <div className="studio-action-row">
          <Button
            type="button"
            className={control}
            disabled={!confirmed || blocked || Boolean(unsaved)}
            onClick={() => {
              if (confirmed && isCurrent()) void controller.publish(form.classification, form.recheck);
            }}
          >
            {m.studio_release_publish_article({}, options)}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={control}
            disabled={blocked}
            onClick={() => {
              if (isCurrent()) controller.cancelReview();
            }}
          >
            {m.library_collection_move_cancel_review({}, options)}
          </Button>
        </div>
      </section>
    </section>
  );
}

/** The acknowledged readback stays a result even when the existing editor owner later observes another revision. */
export function ArticlePublicationOutcome({ state }: { state: StudioState }) {
  const options = { locale: getLocale() };
  const heading = useDecisionFocus();
  const titleId = useId();
  const published = state.published!;
  const acknowledged = published.readbackSelection!;
  const current = state.selected?.source;
  const later =
    current && current.revision.exact.postId === acknowledged.revision.exact.postId && current !== acknowledged;
  return (
    <article className="studio-stack min-w-0 [overflow-wrap:anywhere]" aria-labelledby={titleId}>
      <h3 id={titleId} ref={heading} tabIndex={-1} className="scroll-mt-24 rounded-sm text-2xl leading-tight font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
        {acknowledged.revision.title.trim() || m.own_drafts_no_title({}, options)}
      </h3>
      <p role="status">{m.studio_account_published({}, options)}</p>
      {acknowledged.visibility === 'published' && acknowledged.native?.threadId ? (
        <a
          className={buttonVariants({ variant: 'outline', className: 'ui-control w-fit' })}
          href={threadLocation(options.locale, { id: acknowledged.native.threadId }, undefined, acknowledged.revision.exact.postId)}
        >
          {m.board_feed_open_thread({}, options)}
        </a>
      ) : null}
      <ResourceDetails label={m.studio_revision_exact({}, options)} className="studio-technical">
        <p>
          <RevisionReference full message={m.studio_release_receipt} value={published.revision} locale={options.locale} />
        </p>
        <p>{m.studio_article_acknowledged_help({}, options)}</p>
        <ExactVersionFacts exact={acknowledged.revision.exact} />
      </ResourceDetails>
      {later ? (
        <section className="studio-stack border-t pt-3" aria-label={m.studio_article_current({}, options)}>
          <h4>{m.studio_article_current({}, options)}</h4>
          <p>{m.studio_article_current_help({}, options)}</p>
          <p>
            <bdi>{current.revision.title.trim() || m.own_drafts_no_title({}, options)}</bdi>
          </p>
          <p>
            {current.visibility === 'published'
              ? m.studio_workspace_published_document({}, options)
              : m.studio_workspace_private_draft({}, options)}
          </p>
          <ExactVersionDetails exact={current.revision.exact} />
          {sameExact(current.revision.exact, acknowledged.revision.exact) ? (
            <p>{m.studio_article_current_matches({}, options)}</p>
          ) : null}
        </section>
      ) : null}
    </article>
  );
}
