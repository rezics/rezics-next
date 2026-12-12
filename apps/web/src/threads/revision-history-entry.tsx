import { PostImageSources } from './document-image-credit';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { DocumentBody } from '../document-body';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { Byline, fullDateTime } from './byline';
import { NativeDocumentImage } from './document-media';
import { exactRevisionHref } from './exact-revision-href';
import { revisionDocumentImage } from './exact-revision-media';
import { ExactRevisionInHistoryButton } from './revision-return/history-return-link';
import { RevisionProvenance } from './revision-provenance-view';
import { CopyDiscussionLink } from './copy-discussion-link';
import { HistoryNativeProvenance } from './post-history-current-context';
import { HistoryComparisonReader } from './post-history-current-comparison';
import type { HistoryRevisionContext } from './post-history-lifetime';
import type { HistoryPage } from './post-history-lifetime';
import type { PageAuthor } from '../identity/read';
import {
  revisionHistoryAnchor,
  type HistoryRevision as Revision,
  type RevisionSummary,
} from './revision-history-summary';

export function RevisionEntry({
  revision,
  number,
  authors,
  mentions,
  documentMedia,
  now,
  subjects,
  currentVote,
  currentVotes,
  review,
  focusBoundary = false,
}: {
  revision: Revision;
  number: number;
  authors: HistoryPage['authors'];
  mentions: HistoryPage['mentions'];
  documentMedia: HistoryPage['documentMedia'];
  now: string;
  subjects: HistoryPage['subjects'];
  currentVote: HistoryPage['reviewVotes'][string] | undefined;
  currentVotes?: HistoryPage['reviewVotes'] | undefined;
  review: boolean;
  focusBoundary?: boolean;
}) {
  const locale = getLocale();
  const headingId = `revision-entry-${useId().replaceAll(':', '')}`;
  return (
    <li className="min-w-0 border-t border-border/60 pt-4 first:border-0 first:pt-0">
      <ContentItemFrame
        as="article"
        data-slot="content-item-frame"
        aria-labelledby={headingId}
        className="min-w-0 space-y-3 rounded-xl [overflow-wrap:anywhere]"
      >
        <ContentItemHeading
          level={4}
          id={headingId}
          tabIndex={focusBoundary ? -1 : undefined}
          data-history-focus-boundary={focusBoundary ? '' : undefined}
          className="font-semibold"
        >
          <a
            href={exactRevisionHref({ postId: revision.id, revisionId: revision.revisionId }, locale)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {m.thread_history_version({ number: String(number) })}
          </a>
        </ContentItemHeading>
        <Byline
          author={authors?.[revision.authorId]}
          createdAt={revision.revisedAt ?? revision.createdAt}
          now={now}
          showAuthor
          className="[&_.truncate]:overflow-visible [&_.truncate]:text-clip [&_.truncate]:whitespace-normal"
        />
        <RevisionInspector
          revision={revision}
          mentions={mentions}
          documentMedia={documentMedia}
          subjects={subjects}
          currentVote={currentVote}
          currentVotes={currentVotes}
          review={review}
        />
      </ContentItemFrame>
    </li>
  );
}

/** The original body/media/provenance composition, mounted only for the selected returned row. */
function RevisionInspector({
  revision,
  mentions,
  documentMedia,
  subjects,
  currentVote,
  currentVotes,
  review,
}: {
  revision: Revision;
  mentions: HistoryPage['mentions'];
  documentMedia: HistoryPage['documentMedia'];
  subjects: HistoryPage['subjects'];
  currentVote: HistoryPage['reviewVotes'][string] | undefined;
  currentVotes?: HistoryPage['reviewVotes'] | undefined;
  review: boolean;
}) {
  const locale = getLocale();
  return (
    <>
      {revision.availability === 'available' && revision.body ? (
        <PostImageSources locale={locale} enabled={revision.mediaIds.length > 0} headingLevel={5}>
          <DocumentBody
            className="mx-0! w-full overflow-x-auto [overflow-wrap:anywhere]"
            document={revision.body}
            mentions={mentions}
            locale={locale}
            renderImage={(occurrence) => (
              <NativeDocumentImage
                image={revisionDocumentImage(documentMedia, revision, occurrence.mediaId)}
                occurrence={occurrence}
                alt={occurrence.alt}
                locale={locale}
              />
            )}
          />
        </PostImageSources>
      ) : null}
      <RevisionProvenance
        revision={revision}
        subjects={subjects}
        currentVote={currentVote ?? null}
        currentVotes={currentVotes}
        review={review}
      />
    </>
  );
}

const historyAction =
  'inline-flex max-w-full items-center rounded-sm text-start text-sm whitespace-normal underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** A compact row keeps its immutable address even while its full inspector is unmounted. */
export function RevisionSummaryRow({
  summary,
  entry,
  expanded,
  restored,
  active,
  triggerId,
  inspectorId,
  mentions,
  subjects,
  currentVote,
  currentVotes,
  inspectorAuthor,
  now,
  review,
  focusBoundary,
  onInspect,
  onCollapse,
  onNavigate,
  isCurrent,
  openExactRevision,
}: {
  summary: RevisionSummary;
  entry: { revision: Revision; documentMedia: HistoryPage['documentMedia']; native?: HistoryRevisionContext };
  expanded: boolean;
  restored: boolean;
  active: boolean;
  triggerId: string;
  inspectorId: string;
  mentions: HistoryPage['mentions'];
  subjects: HistoryPage['subjects'];
  currentVote: HistoryPage['reviewVotes'][string] | undefined;
  currentVotes?: HistoryPage['reviewVotes'] | undefined;
  inspectorAuthor: PageAuthor | undefined;
  now: string;
  review: boolean;
  focusBoundary: boolean;
  onInspect: () => void;
  onCollapse: () => void;
  onNavigate: (() => void) | undefined;
  isCurrent: () => boolean;
  openExactRevision?: ((postId: string, revisionId: string) => void) | undefined;
}) {
  const locale = getLocale();
  const headingId = `${triggerId}-heading`;
  const availabilityId = `${triggerId}-availability`;
  const ordinal = new Intl.NumberFormat(locale).format(summary.index + 1);
  const href = exactRevisionHref({ postId: summary.postId, revisionId: summary.revisionId }, locale);
  const bodyAvailable = summary.availability === 'available';
  const timestamp = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(summary.recordedAt));

  return (
    <li
      id={revisionHistoryAnchor(summary.postId, summary.revisionId)}
      className="min-w-0 scroll-mt-6 border-t border-border/60 py-3 first:border-0"
      data-history-summary=""
      data-history-selected={expanded ? '' : undefined}
    >
      <ContentItemFrame
        as="article"
        data-slot="content-item-frame"
        aria-labelledby={headingId}
        className="min-w-0 space-y-3 [overflow-wrap:anywhere]"
      >
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1 space-y-1">
            <ContentItemHeading
              level={4}
              id={headingId}
              tabIndex={focusBoundary ? -1 : undefined}
              data-history-focus-boundary={focusBoundary ? '' : undefined}
              className="font-semibold"
            >
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-describedby={bodyAvailable ? undefined : `${availabilityId}-body`}
                title={m.revision_history_new_tab()}
                className={historyAction}
              >
                {m.thread_history_version({ number: ordinal })}
              </a>
            </ContentItemHeading>
            {expanded && active ? (
              <Byline author={inspectorAuthor} createdAt={summary.recordedAt} now={now} showTime={false} size="sm" />
            ) : (
              <p className="text-sm text-muted-foreground">
                {summary.authorHref ? (
                  <a href={summary.authorHref} className={historyAction}>
                    {summary.author}
                  </a>
                ) : (
                  <span>{summary.author}</span>
                )}
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              <span>{summary.revised ? m.revision_history_revised() : m.revision_history_created()} </span>
              <time dateTime={summary.recordedAt} title={fullDateTime(summary.recordedAt, locale)}>
                {timestamp} UTC
              </time>
            </p>
          </div>
          <Button
            id={triggerId}
            type="button"
            variant={expanded ? 'secondary' : 'outline'}
            aria-expanded={expanded}
            aria-controls={expanded ? inspectorId : undefined}
            aria-describedby={availabilityId}
            data-history-inspect={summary.index}
            onClick={expanded ? onCollapse : onInspect}
            className="h-auto min-h-7 max-w-full text-start whitespace-normal [overflow-wrap:anywhere]"
          >
            {expanded
              ? m.revision_history_collapse({ number: ordinal })
              : m.revision_history_inspect({ number: ordinal })}
          </Button>
        </header>
        <ul id={availabilityId} className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <li id={`${availabilityId}-body`} className={bodyAvailable ? 'sr-only' : undefined}>
            {bodyAvailable
              ? m.revision_history_body_available()
              : summary.availability === 'erased'
                ? m.revision_history_body_erased()
                : m.revision_history_body_unavailable()}
          </li>
          {summary.licence ? (
            <li>
              {m.thread_history_licence()}: {summary.licence}
            </li>
          ) : null}
          {summary.subjectCount > 0 ? (
            <li>
              {m.revision_history_subjects({ count: new Intl.NumberFormat(locale).format(summary.subjectCount) })}
            </li>
          ) : null}
          {summary.scored ? (
            <li>{m.revision_history_rating_recorded()}</li>
          ) : review ? (
            <li>
              {entry.native
                ? entry.native.reviewState === 'unavailable'
                  ? m.post_history_score_failed()
                  : m.post_history_score_concealed()
                : m.thread_provenance_unscored()}
            </li>
          ) : null}
        </ul>
        {expanded && active ? (
          <section
            id={inspectorId}
            aria-label={m.revision_history_inspector({ number: ordinal })}
            data-history-inspector=""
            className="min-w-0 space-y-4 rounded-xl bg-muted/40 p-3 sm:p-5"
            onKeyDown={(event) => {
              // Nested media, spoiler and provenance controls retain their own Escape behaviour.
              if (event.key === 'Escape' && !event.defaultPrevented && event.target === event.currentTarget) {
                event.preventDefault();
                onCollapse();
              }
            }}
            tabIndex={-1}
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{m.revision_history_inspector({ number: ordinal })}</p>
              <Button
                type="button"
                variant="ghost"
                onClick={onCollapse}
                className="h-auto min-h-7 max-w-full text-start whitespace-normal [overflow-wrap:anywhere]"
              >
                {m.revision_history_close_inspector()}
              </Button>
            </div>
            {restored ? (
              <p role="status" className="text-sm text-muted-foreground">
                {m.revision_return_restored()}
              </p>
            ) : null}
            {bodyAvailable ? (
              <Button
                type="button"
                variant="outline"
                className="h-auto max-w-full whitespace-normal"
                onClick={() => {
                  if (isCurrent()) document.getElementById(`${inspectorId}-actions`)?.focus();
                }}
              >
                {m.revision_history_jump_actions()}
              </Button>
            ) : null}
            {!bodyAvailable ? (
              <p role="note" className="text-sm text-muted-foreground">
                {summary.availability === 'erased'
                  ? m.revision_history_erased_explanation()
                  : m.revision_history_unavailable_explanation()}
              </p>
            ) : null}
            {entry.revision.parentId ? <p>{m.post_history_reply()}</p> : null}
            <details className="min-w-0 text-sm [overflow-wrap:anywhere]">
              <NativeDisclosureSummary className="cursor-pointer text-muted-foreground">
                {m.thread_provenance_heading()}
              </NativeDisclosureSummary>
              <dl className="space-y-2 text-sm [overflow-wrap:anywhere]">
                <div>
                  <dt className="font-medium">{m.exact_revision_id()}</dt>
                  <dd dir="ltr">{summary.revisionId}</dd>
                </div>
                <div>
                  <dt className="font-medium">{m.lifecycle_account_id()}</dt>
                  <dd dir="ltr">{entry.revision.authorId}</dd>
                </div>
              </dl>
            </details>
            <RevisionInspector
              revision={entry.revision}
              mentions={mentions}
              documentMedia={entry.documentMedia}
              subjects={subjects}
              currentVote={currentVote}
              currentVotes={currentVotes}
              review={entry.native ? false : review}
            />
            {entry.native ? <HistoryNativeProvenance native={entry.native} review={review} /> : null}
            <footer
              id={`${inspectorId}-actions`}
              tabIndex={-1}
              className="scroll-mt-6 space-y-2 border-t border-border/60 pt-3"
            >
              <p id={`${inspectorId}-selected`} className="text-sm font-medium">
                {m.post_history_comparison_from()}: <span dir="ltr">{summary.revisionId}</span>
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                {bodyAvailable && openExactRevision ? (
                  <ExactRevisionInHistoryButton
                    onOpen={() => {
                      if (isCurrent()) openExactRevision(summary.postId, summary.revisionId);
                    }}
                    className={historyAction}
                  />
                ) : null}
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby={bodyAvailable ? undefined : `${availabilityId}-body`}
                  className={historyAction}
                >
                  {m.revision_history_open_exact()}
                </a>
                {onNavigate ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={onNavigate}
                    className="h-auto min-h-7 max-w-full text-start whitespace-normal [overflow-wrap:anywhere]"
                  >
                    {m.revision_history_back_to_navigator()}
                  </Button>
                ) : null}
              </div>
              {bodyAvailable ? (
                <div
                  role="group"
                  aria-labelledby={`${inspectorId}-selected`}
                  className="flex min-w-0 flex-wrap items-center gap-2 text-sm"
                >
                  <p className="min-w-0 grow basis-56 text-muted-foreground">{m.exact_revision_permalink_hint()}</p>
                  <CopyDiscussionLink href={href} copyOnly />
                </div>
              ) : null}
            </footer>
            {entry.native?.comparison ? (
              <HistoryComparisonReader comparison={entry.native.comparison} isCurrent={isCurrent} />
            ) : null}
          </section>
        ) : null}
      </ContentItemFrame>
    </li>
  );
}
