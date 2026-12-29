import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import type { MenuEntry } from '@rezics/ui/menu';
import { ResourceMoreActions } from '../report/content-actions';
import { PreviewImages } from '../editor/preview-images';
import { BoardArrival } from './subject-boards/board-arrival';
import { boardReturnHref, type BoardCitation } from './subject-boards/board-source';
import { PreviewScope } from './subject-boards/preview-scope';
import { renderSubjectExtension } from './subject-boards/reader';
import { PostImageSources } from './document-image-credit';
import { PostLanguages } from './post-languages';
import { PostReadingBody } from './post-reading-body';
import { standardBookReviewRating } from '@rezics/composition';
import { ReviewScore } from '../features/pages/book-rating-stars';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import type { AnswerOrigin } from './answer-origin';
import { replyParentExcerpt } from './reply-parent-excerpt';
import { ReplyCorrection } from './reply-correction';
import { PostInspection } from './post-inspection';
import { ArrowLeft, History } from 'lucide-react';
import type { RenderReadingTools } from './reading-body';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { realmHomePath, realmRulesAnchor } from '../community/realm-destination';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { Byline } from './byline';
import { CopyDiscussionLink } from './copy-discussion-link';
import { NativeDocumentImage } from './document-media';
import type { ExactRevisionIdentity, ExactRevisionState } from './exact-revision';
import { exactRevisionHref } from './exact-revision-href';
import { revisionDocumentImage } from './revision-images';
import { RevisionProvenance } from './revision-provenance-view';
import { HistoryReturnLink } from './revision-return/history-return-link';
import type { HistoryReturnTarget } from './revision-return/history-return';
import { threadLocation } from './thread-href';

const returnLink =
  'inline-flex ui-control max-w-full items-center gap-2 rounded-sm text-sm underline underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Immutable document reading region; shadcn provides controls, but no revision/provenance reader. */
export function ExactRevisionView({
  identity,
  page,
  historyReturn,
  origin,
  board,
  comparison = false,
  focusUnavailable = false,
  replyComparison,
  onRetry,
  readingIdentity,
  isReadingCurrent,
}: {
  identity: ExactRevisionIdentity;
  page: ExactRevisionState;
  /** Omitted for direct entry, null when the incoming selection could not be restored. */
  historyReturn?: HistoryReturnTarget | null;
  origin?: AnswerOrigin | undefined;
  board?: BoardCitation | undefined;
  comparison?: boolean;
  focusUnavailable?: boolean;
  replyComparison?: ReactNode;
  onRetry?: () => void;
  readingIdentity?: unknown;
  isReadingCurrent?: () => boolean;
}) {
  const locale = getLocale();
  const unavailable = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (focusUnavailable) unavailable.current?.focus();
  }, [focusUnavailable, page.state]);
  const [citation, setCitation] = useState<string>();
  const threadTitleId = `revision-thread-${useId().replaceAll(':', '')}`;
  if (
    page.state === 'ready' &&
    (page.revision.id !== identity.postId || page.revision.revisionId !== identity.revisionId)
  ) {
    page = { state: 'unavailable', status: 404 };
  }
  if (page.state === 'ready' && (origin?.threadId !== page.thread.id || page.revision.threadId !== page.thread.id))
    origin = undefined;
  // Only the standard question has a fixed scale. The exact read has no custom question snapshots.
  const recordedRating =
    page.state === 'ready'
      ? (page.revision.voteCitations ?? [page.revision.voteCitation])
          .map(standardBookReviewRating)
          .find((value) => value !== undefined)
      : undefined;
  const intent = board ? { occurrenceId: board.occurrenceId, revisionId: identity.revisionId } : undefined;
  const postHref =
    page.state === 'ready' ? threadLocation(locale, page.thread, undefined, page.revision.id) : undefined;
  const returnHref = postHref && intent ? boardReturnHref(postHref, intent) : postHref;
  const verification = page.state === 'ready' ? page.verification : undefined;
  const realm = page.state === 'ready' ? page.rulesRealm : undefined;
  const realmHref = realm ? `/${locale}${realmHomePath(realm.id)}` : undefined;
  const historyLink = historyReturn ? (
    <HistoryReturnLink target={historyReturn} revisionId={identity.revisionId} className={returnLink} />
  ) : null;
  const threadReturn =
    page.state === 'ready' && returnHref ? (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
        <a className={returnLink} href={returnHref} aria-describedby={page.thread.title ? threadTitleId : undefined}>
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          {m.exact_revision_back()}
        </a>
        {page.thread.title ? (
          <span id={threadTitleId} className="min-w-0 text-muted-foreground wrap-anywhere">
            {page.thread.title}
          </span>
        ) : null}
      </div>
    ) : null;
  return (
    <ContentItemFrame
      as="article"
      data-slot="content-item-frame"
      className={
        comparison
          ? 'min-w-0 space-y-2 [overflow-wrap:anywhere]'
          : 'mx-auto w-full min-w-0 max-w-3xl space-y-6 py-3 text-foreground sm:py-6 [overflow-wrap:anywhere]'
      }
      aria-busy={page.state === 'loading'}
    >
      <header className="space-y-3">
        {realm && realmHref ? (
          <div className="min-w-0 border-b pb-2 text-sm">
            <div className="flex flex-wrap items-center gap-x-5">
              <a href={realmHref} className={returnLink}>
                <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                <bdi className="min-w-0 wrap-anywhere">{realm.title}</bdi>
              </a>
              <a href={`${realmHref}?view=about#${realmRulesAnchor}`} className={returnLink}>
                {m.rwrulesread_view()}
              </a>
            </div>
            <p className="leading-6">{realm.adopted ? m.rwrulesread_current() : m.rwrulesread_different()}</p>
          </div>
        ) : null}
        {origin ? (
          <div className="flex flex-wrap items-center gap-x-3 text-sm">
            <a className={returnLink} href={origin.href} data-slot="answer-origin">
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              {origin.questions ? m.subject_questions() : m.subject_discussion()}
              <bdi className="font-mono text-xs">{shortenIdentifier(origin.subjectId)}</bdi>
            </a>
            {page.state === 'ready' && page.thread.title ? (
              <bdi className="min-w-0 text-muted-foreground wrap-anywhere">{page.thread.title}</bdi>
            ) : null}
          </div>
        ) : (
          !comparison && (historyLink ?? threadReturn)
        )}
        <div className="space-y-2">
          {!comparison && <PageHeading>{m.exact_revision_heading()}</PageHeading>}
          {origin && page.state === 'ready' && (
            <p className="text-sm leading-6 text-muted-foreground">{m.exact_revision_answer_origin()}</p>
          )}
          {recordedRating !== undefined && <ReviewScore value={recordedRating} locale={locale} />}
          {page.state === 'ready' && page.thread.differentHead ? (
            <p className="flex min-w-0 items-start gap-2 text-sm leading-6 text-muted-foreground">
              <History aria-hidden="true" className="mt-1 size-4 shrink-0" />
              {m.exact_revision_different_head()}
            </p>
          ) : null}
        </div>
      </header>
      {page.state === 'loading' ? <p role="status">{m.exact_revision_loading()}</p> : null}
      {page.state === 'unavailable' ? (
        <>
          <p ref={unavailable} role="status" tabIndex={-1} aria-label={m.exact_revision_unavailable()}>
            {m.exact_revision_unavailable()}
          </p>
          {board && !comparison && !historyReturn ? (
            <a className={returnLink} href={threadLocation(locale, { id: board.threadId }, undefined, identity.postId)}>
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              {m.exact_revision_back()}
            </a>
          ) : null}
        </>
      ) : null}
      {page.state === 'problem' ? (
        <div className="space-y-3">
          <p role="alert">{m.exact_revision_problem()}</p>
          {onRetry ? (
            <Button type="button" variant="outline" className="ui-control text-start" onClick={onRetry}>
              {m.exact_revision_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {page.state === 'ready' ? (
        <section className="exact-revision-reading min-w-0 space-y-5" aria-label={m.exact_revision_heading()}>
          <BoardArrival {...identity} threadId={page.thread.id} historical intent={intent}>
            <RevisionArticle
              inlineOutline={comparison}
              replyComparison={citation?.endsWith('#translation') ? null : replyComparison}
              onCitation={setCitation}
              page={page}
              identity={identity}
              readingIdentity={readingIdentity}
              isReadingCurrent={isReadingCurrent}
            />
          </BoardArrival>
          <footer className="space-y-1 border-t pt-3 text-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {!comparison && (
                <p className="min-w-0 grow basis-full sm:basis-56 text-muted-foreground">
                  {m.exact_revision_permalink_hint()}
                </p>
              )}
              <PostInspection
                key={exactRevisionHref(identity, locale)}
                detailsLabel={m.thread_provenance_heading()}
                details={
                  <>
                    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 text-sm [overflow-wrap:anywhere]">
                      <div>
                        <dt className="font-medium">{m.exact_revision_post()}</dt>
                        <dd className="mt-1 font-mono text-xs leading-5 select-text">
                          <ResourceIdentifier label={m.exact_revision_post()} value={identity.postId} />
                        </dd>
                      </div>
                      <div>
                        <dt className="font-medium">{m.exact_revision_id()}</dt>
                        <dd className="mt-1 font-mono text-xs leading-5 select-text">
                          <ResourceIdentifier label={m.exact_revision_id()} value={identity.revisionId} />
                        </dd>
                      </div>
                    </dl>
                    <RevisionProvenance revision={page.revision} subjects={[]} showLicence={false} />
                  </>
                }
              >
                {(entries, triggerRef) => (
                  <CopyDiscussionLink
                    href={citation ?? exactRevisionHref(identity, locale)}
                    copyOnly
                    extraEntries={entries}
                    triggerRef={triggerRef}
                    {...(!comparison && verification?.sitekey
                      ? {
                          renderMenu: (items: MenuEntry[]) => (
                            <ResourceMoreActions
                              target={{ kind: 'post', id: identity.postId }}
                              ruleSource={
                                page.thread.placeId
                                  ? { kind: 'place', id: page.thread.placeId }
                                  : { kind: 'thread', id: page.thread.id }
                              }
                              revisionId={identity.revisionId}
                              verification={verification}
                              showCopyLink={false}
                              triggerRef={triggerRef}
                              extraEntries={items}
                              labels={{
                                moreActions: m.thread_content_more_actions(),
                                report: m.modversion_report(),
                                target: [
                                  page.thread.title,
                                  m.exact_revision_id() + ' ' + shortenIdentifier(identity.revisionId),
                                ]
                                  .filter(Boolean)
                                  .join(' · '),
                              }}
                              {...(isReadingCurrent ? { sourceIsCurrent: isReadingCurrent } : {})}
                            />
                          ),
                        }
                      : {})}
                  />
                )}
              </PostInspection>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              {historyLink}
              {!comparison && page.linkedReply && isReadingCurrent && (
                <ReplyCorrection
                  key={exactRevisionHref(identity, locale)}
                  reply={identity}
                  excerpt={replyParentExcerpt(page.revision.body)}
                  originSubject={origin?.subjectId}
                  current={isReadingCurrent}
                />
              )}
              {historyReturn ? (
                threadReturn
              ) : returnHref && !comparison ? (
                <a className={returnLink} href={returnHref}>
                  {m.exact_revision_open_post()}
                </a>
              ) : null}
            </div>
          </footer>
        </section>
      ) : null}
      {historyReturn === null && (
        <p role="status" className="border-t pt-3 text-sm text-muted-foreground">
          {m.revision_return_unavailable()}
        </p>
      )}
    </ContentItemFrame>
  );
}

/** Shared reading body for an immutable revision and its editorial placements. */
export function RevisionArticle({
  page,
  identity,
  readingIdentity,
  isReadingCurrent,
  language,
  translate = false,
  onCitation,
  replyComparison,
  renderTools,
  inlineOutline = false,
}: {
  page: Extract<ExactRevisionState, { state: 'ready' }>;
  identity: ExactRevisionIdentity;
  readingIdentity?: unknown;
  isReadingCurrent?: (() => boolean) | undefined;
  language?: string;
  translate?: boolean;
  onCitation?: (href: string) => void;
  replyComparison?: ReactNode;
  renderTools?: RenderReadingTools;
  inlineOutline?: boolean;
}) {
  const locale = getLocale();
  return (
    <>
      {!renderTools && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-y py-3">
          <Byline
            historical
            publishedByDelegate={page.revision.publishedByDelegate}
            author={page.authors?.[page.revision.authorId]}
            createdAt={page.revision.revisedAt ?? page.revision.createdAt}
            now={page.now}
          />
          <p className="max-w-full text-xs text-muted-foreground">
            {m.thread_history_licence()}{' '}
            <span className="ms-1 select-text font-medium text-foreground">{page.revision.licence}</span>
          </p>
        </div>
      )}
      {replyComparison}
      <PostLanguages
        onCitation={onCitation}
        post={page.revision}
        admitted={page}
        locale={locale}
        exact={!translate}
        renderTools={renderTools}
        isCurrent={isReadingCurrent}
      >
        <PreviewScope identity={readingIdentity ?? page.revision}>
          <PreviewImages.Provider value={(id) => revisionDocumentImage(page.documentMedia, page.revision, id)}>
            <PostImageSources locale={locale} enabled={page.revision.mediaIds.length > 0} headingLevel={2}>
              <PostReadingBody
                linkedVideos
                inlineOutline={inlineOutline}
                renderExtension={(occurrence) =>
                  renderSubjectExtension(occurrence, { ...identity, threadId: page.thread.id, immutable: true })
                }
                key={`${page.revision.id}:${page.revision.revisionId}`}
                readerIdentity={readingIdentity ?? page.revision}
                {...(isReadingCurrent ? { isReaderCurrent: isReadingCurrent } : {})}
                wideVisitKey={`immutable-revision:${identity.postId}:${identity.revisionId}`}
                documentLanguage={
                  page.revision.translations?.sourceLanguage ??
                  language ??
                  (typeof page.revision.body.doc.attrs?.lang === 'string' ? page.revision.body.doc.attrs.lang : null)
                }
                document={page.revision.body}
                mentions={page.mentions}
                locale={locale}
                renderImage={(occurrence) => (
                  <NativeDocumentImage
                    image={revisionDocumentImage(page.documentMedia, page.revision, occurrence.mediaId)}
                    occurrence={occurrence}
                    alt={occurrence.alt}
                    locale={locale}
                  />
                )}
              />
            </PostImageSources>
          </PreviewImages.Provider>
        </PreviewScope>
      </PostLanguages>
    </>
  );
}
