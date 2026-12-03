import { PostReadingBody } from './post-reading-body';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { useId, type MouseEventHandler } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { boardReturnMatches } from './board-navigation';
import { Byline } from './byline';
import { NativeDocumentImage } from './document-media';
import type { ExactRevisionIdentity, ExactRevisionState } from './exact-revision';
import { revisionDocumentImage } from './exact-revision-media';
import { RevisionProvenance } from './revision-provenance-view';
import { HistoryReturnLink } from './revision-return/history-return-link';
import type { HistoryReturnTarget } from './revision-return/history-return';
import { threadLocation } from './thread-href';

/** Immutable document reading region; shadcn provides controls, but no revision/provenance reader. */
export function ExactRevisionView({
  identity,
  page,
  historyReturn,
  boardReturn,
  boardRecovery,
  onRetry,
  readingIdentity,
  isReadingCurrent,
}: {
  identity: ExactRevisionIdentity;
  page: ExactRevisionState;
  historyReturn?: HistoryReturnTarget;
  boardReturn?: string;
  boardRecovery?: { href: string; onFollow: MouseEventHandler<HTMLAnchorElement> };
  onRetry?: () => void;
  readingIdentity?: unknown;
  isReadingCurrent?: () => boolean;
}) {
  const locale = getLocale();
  const detailsId = `revision-details-${useId().replaceAll(':', '')}`;
  if (
    page.state === 'ready' &&
    (page.revision.id !== identity.postId || page.revision.revisionId !== identity.revisionId)
  ) {
    page = { state: 'unavailable', status: 404 };
  }
  const origin =
    page.state === 'ready' && boardReturn && boardReturnMatches(boardReturn, page.thread.boardId, locale)
      ? boardReturn
      : undefined;
  const fallbackHref =
    page.state === 'ready'
      ? threadLocation(locale, page.thread, undefined, page.revision.id, undefined, origin)
      : undefined;
  const returnHref = fallbackHref ?? boardRecovery?.href;
  return (
    <ContentItemFrame
      as="article"
      data-slot="content-item-frame"
      className="mx-auto w-full min-w-0 max-w-3xl space-y-6 text-foreground [overflow-wrap:anywhere]"
      aria-busy={page.state === 'loading'}
    >
      <header className="space-y-3">
        {historyReturn ? (
          <HistoryReturnLink
            target={historyReturn}
            revisionId={identity.revisionId}
            className="inline-flex max-w-full items-center rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        ) : returnHref ? (
          <a
            href={returnHref}
            onClick={boardRecovery?.onFollow}
            className="inline-flex max-w-full items-center rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {fallbackHref ? m.exact_revision_back() : m.board_reading_return()}
          </a>
        ) : null}
        <PageHeading>{m.exact_revision_heading()}</PageHeading>
        <p className="text-sm text-muted-foreground">{m.exact_revision_read_only()}</p>
      </header>
      {page.state === 'loading' ? <p role="status">{m.exact_revision_loading()}</p> : null}
      {page.state === 'unavailable' ? <p role="status">{m.exact_revision_unavailable()}</p> : null}
      {page.state === 'problem' ? (
        <div className="space-y-3">
          <p role="alert">{m.exact_revision_problem()}</p>
          {onRetry ? (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full text-start whitespace-normal [overflow-wrap:anywhere]"
              onClick={onRetry}
            >
              {m.exact_revision_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {page.state === 'ready' ? (
        <section className="min-w-0 space-y-5" aria-label={m.exact_revision_heading()}>
          {page.thread.differentHead ? (
            <p className="text-sm text-muted-foreground">{m.exact_revision_different_head()}</p>
          ) : null}
          <Byline
            author={page.authors?.[page.revision.authorId]}
            createdAt={page.revision.revisedAt ?? page.revision.createdAt}
            now={page.now}
            className="[&_.truncate]:overflow-visible [&_.truncate]:text-clip [&_.truncate]:whitespace-normal"
          />
          <PostReadingBody
            key={`${page.revision.id}:${page.revision.revisionId}`}
            readerIdentity={readingIdentity ?? page.revision}
            {...(isReadingCurrent ? { isReaderCurrent: isReadingCurrent } : {})}
            wideVisitKey={`immutable-revision:${identity.postId}:${identity.revisionId}`}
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
          <Collapsible className="min-w-0">
            <p className="mb-1 text-xs text-muted-foreground">
              {m.thread_history_licence()}: {page.revision.licence}
            </p>
            <CollapsibleTrigger
              aria-controls={detailsId}
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto min-h-6 max-w-full text-start whitespace-normal [overflow-wrap:anywhere]"
                />
              }
            >
              {m.thread_provenance_heading()}
            </CollapsibleTrigger>
            <CollapsibleContent id={detailsId} keepMounted className="min-w-0 space-y-4 pt-3">
              <dl className="space-y-2 text-sm [overflow-wrap:anywhere]">
                <div>
                  <dt className="font-medium">{m.exact_revision_post()}</dt>
                  <dd className="select-text">
                    <bdi dir="ltr">{identity.postId}</bdi>
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">{m.exact_revision_id()}</dt>
                  <dd className="select-text">
                    <bdi dir="ltr">{identity.revisionId}</bdi>
                  </dd>
                </div>
              </dl>
              <RevisionProvenance revision={page.revision} subjects={[]} showLicence={false} />
            </CollapsibleContent>
          </Collapsible>
        </section>
      ) : null}
      {!historyReturn && (
        <p role="status" className="border-t pt-3 text-sm text-muted-foreground">
          {m.revision_return_unavailable()}
        </p>
      )}
    </ContentItemFrame>
  );
}
