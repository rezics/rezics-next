import { useId, type MouseEvent } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { threadLocation } from '../../threads/thread-href';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import type { PageTrail } from '../../search/visited-pages';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { BoardModerationHeader } from '../board-moderation-header';
import { ModerationReadNotice, ModerationReference } from '../presentation';
import {
  publicationSignalsHref,
  type PublicationSignal,
  type PublicationSignalsPage,
  type PublicationSignalState,
} from './model';
import { PublicationSignalReview, type PreparePublicationSignalReview } from './review-control';

const categories = {
  none: m.moderation_signals_category_none,
  spam: m.report_spam,
  harassment: m.moderation_signals_category_harassment,
  threat: m.moderation_signals_category_threat,
  other: m.report_other,
};
const dispositions = {
  no_change: m.moderation_signals_assessment_no_change,
  review: m.moderation_signals_assessment_review,
  prioritize: m.moderation_signals_assessment_prioritize,
};

function SignalRow({
  item,
  guard,
  canCommand,
  prepareReview,
}: {
  item: PublicationSignal;
  guard: (event: MouseEvent<HTMLAnchorElement>) => void;
  canCommand: (() => boolean) | undefined;
  prepareReview: PreparePublicationSignalReview | undefined;
}) {
  const heading = useId();
  const locale = getLocale();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  return (
    <li>
      <ContentItemFrame aria-labelledby={heading} className="min-w-0 space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <ContentItemHeading id={heading} level={2} className="text-base font-semibold">
              {m.moderation_signals_rapid()}
            </ContentItemHeading>
            <time dateTime={item.detectedAt} className="text-sm text-muted-foreground">
              {date.format(new Date(item.detectedAt))}
            </time>
          </div>
          <a
            className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
            href={threadLocation(locale, { id: item.threadId }, undefined, item.postId)}
            onClick={guard}
            aria-label={m.moderation_signals_open_exact({ id: item.postId })}
          >
            {m.moderation_signals_open()}
          </a>
        </div>
        <p className="text-sm">
          {m.moderation_signals_threshold({
            threshold: number.format(item.threshold),
            seconds: number.format(item.windowSeconds),
          })}
        </p>
        {item.assessment ? (
          <section aria-label={m.moderation_signals_assessment()} className="space-y-1 border-s-2 ps-3 text-sm">
            <p className="font-medium">{dispositions[item.assessment.disposition]()}</p>
            <p>
              {m.moderation_signals_assessment_summary({
                category: categories[item.assessment.category](),
                confidence: percent.format(item.assessment.confidence),
              })}
            </p>
          </section>
        ) : null}
        <ModerationReference
          label={m.moderation_workbench_case_reference()}
          fields={[
            { label: m.moderation_signals_reference_signal(), value: item.id },
            { label: m.moderation_signals_reference_post(), value: item.postId },
            {
              label: m.moderation_signals_reference_revision(),
              value: (
                <a className="underline underline-offset-4" href={exactRevisionHref(item, locale)} onClick={guard}>
                  {item.revisionId}
                </a>
              ),
            },
          ]}
        />
        <PublicationSignalReview item={item} date={date} canCommand={canCommand} prepareReview={prepareReview} />
      </ContentItemFrame>
    </li>
  );
}

export function PublicationSignalsView({
  placeId,
  publicationKind,
  cursor,
  trail,
  state = 'pending',
  page,
  isCurrent,
  canCommand,
  prepareReview,
  onRetry,
  onNavigate,
}: {
  placeId: string;
  publicationKind?: 'review' | undefined;
  cursor?: string | undefined;
  trail?: PageTrail;
  state?: PublicationSignalState | undefined;
  page: PublicationSignalsPage;
  isCurrent?: () => boolean;
  canCommand?: (() => boolean) | undefined;
  prepareReview?: PreparePublicationSignalReview;
  onRetry?: () => void;
  onNavigate?: (href: string) => void;
}) {
  const guard = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isCurrent?.() === false) {
      event.preventDefault();
      return;
    }
    if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(event.currentTarget.getAttribute('href')!);
  };
  const ready = page.state === 'ready';
  const queue = ready ? page.queue : state;
  const restartHref = localizeHref(publicationSignalsHref(placeId, undefined, queue, publicationKind));
  const first = (
    <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={restartHref} onClick={guard}>
      {m.moderation_signals_first()}
    </a>
  );
  const message =
    page.state === 'loading'
      ? m.moderation_signals_loading()
      : page.state === 'denied'
        ? m.moderation_signals_denied()
        : page.state === 'stale'
          ? m.moderation_queue_stale()
          : m.moderation_signals_unavailable();
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-4xl gap-5">
      <BoardModerationHeader
        boardId={placeId}
        {...(publicationKind ? { publicationKind } : {})}
        activeTab="signals"
        currentSignalHref={localizeHref(publicationSignalsHref(placeId, cursor, queue, publicationKind))}
        title={m.moderation_signals_title()}
        description={m.moderation_signals_intro()}
        admitted={ready && isCurrent?.() !== false}
        onNavigate={guard}
      />
      {ready ? (
        <>
          <nav aria-label={m.moderation_filter_status()} className="flex min-w-0 flex-wrap gap-2">
            {(['pending', 'reviewed'] as const).map((tab) => {
              const label = tab === 'pending' ? m.moderation_filter_pending() : m.moderation_signals_reviewed();
              const className = 'ui-control';
              return queue === tab ? (
                <span key={tab} aria-current="page" className={buttonVariants({ variant: 'secondary', className })}>
                  {label}
                </span>
              ) : (
                <a
                  key={tab}
                  className={buttonVariants({ variant: 'outline', className })}
                  href={localizeHref(publicationSignalsHref(placeId, undefined, tab, publicationKind))}
                  onClick={guard}
                >
                  {label}
                </a>
              );
            })}
          </nav>
          {page.items.length ? (
            <ol className="grid min-w-0 gap-3">
              {page.items.map((item) => (
                <SignalRow
                  key={item.id}
                  item={item}
                  guard={guard}
                  canCommand={canCommand}
                  prepareReview={
                    queue === 'pending' && page.viewer.markReviewed === 'permitted' ? prepareReview : undefined
                  }
                />
              ))}
            </ol>
          ) : (
            <p role="status">
              {page.nextCursor
                ? m.moderation_signals_sparse()
                : queue === 'pending'
                  ? m.moderation_signals_empty()
                  : m.moderation_signals_reviewed_empty()}
            </p>
          )}
          {cursor || page.nextCursor || onRetry ? (
            <div
              className="flex flex-wrap items-center gap-2"
              onClickCapture={(event) => {
                if (isCurrent?.() === false) event.preventDefault();
              }}
            >
              <VisitedPageNavigation
                current={cursor}
                offered={page.nextCursor}
                trail={trail}
                section={m.moderation_signals_title()}
                href={(target) => localizeHref(publicationSignalsHref(placeId, target, queue, publicationKind))}
                onMove={({ href }) => {
                  if (isCurrent?.() === false) return;
                  if (!onNavigate) return false;
                  onNavigate(href);
                }}
              />
              {onRetry ? (
                <Button type="button" variant="ghost" className="ui-control" onClick={onRetry}>
                  {m.moderation_queue_refresh()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <ModerationReadNotice
          message={message}
          role={page.state === 'stale' || page.state === 'unavailable' ? 'alert' : 'status'}
          busy={page.state === 'loading'}
        >
          {page.state === 'stale' ? first : null}
          {page.state === 'unavailable' && onRetry ? (
            <Button type="button" className="ui-control" onClick={onRetry}>
              {m.moderation_queue_retry()}
            </Button>
          ) : null}
        </ModerationReadNotice>
      )}
    </section>
  );
}
