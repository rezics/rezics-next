import { useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { ContentItem } from '@rezics/ui/content-item';
import { Cover, ReadingDisclosureScope } from '@rezics/ui/cover';
import { DocumentValue, readableDocument } from '../../../features/pages/document-value';
import type { OverviewValue } from '../../../features/pages/overview';
import { isRecord } from '../../../features/pages/shared';
import { feedCardKindLabel, feedCardLinkClassName } from '../../../features/feed/card-presentation';
import { PublicReplyParent, PublicReviewDetails, feedCardTime } from '../../../features/feed/card-attribution';
import { feedConversationActivity, formatConversationReplyCount } from '../../../threads/activity';
import { threadLocation } from '../../../threads/thread-href';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { accountHref } from '../../../subject/subject-href';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { locales, type Locale } from '../../../paraglide/runtime.js';
import {
  rememberContribution,
  rememberRoutedContribution,
  restoreContribution,
  restoreContributionRecovery,
  restoreRoutedContributionRecovery,
  contributionReturnOccurrence,
  type RoutedContributionReturn,
} from './navigation';
import { ContributionRowActions } from './row-actions';
import { useContributionWindowRoute } from '../contribution-windows/route';

export type ContributionKind = 'reply' | 'review' | 'discussion';

const key = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
const publicItem = (item: Record<string, unknown>) =>
  (item.availability === undefined || item.availability === 'available') &&
  (item.visibility === undefined || item.visibility === 'published' || item.visibility === 'protected');

function threadAddress(id: string, title: unknown): { id: string; title?: string | null } {
  return typeof title === 'string' || title === null ? { id, title } : { id };
}

/** Native IDs select destinations; the title supplies only the optional canonical slug. */
export function contributionDestination(item: Record<string, unknown>, kind: ContributionKind, locale: string) {
  if (!key(item.id)) return undefined;
  if (kind !== 'reply') return threadLocation(locale, threadAddress(item.id, item.title));
  if (!key(item.threadId)) return undefined;
  const thread = isRecord(item.thread) && item.thread.id === item.threadId ? item.thread : undefined;
  return threadLocation(locale, threadAddress(item.threadId, thread?.title), undefined, item.id);
}

/** Content owns the missing author-page card context; no recursive thread/Subject fallback is permitted. */
export const AUTHOR_CONTRIBUTION_CONTEXT_OWNER = 'Content: author_posts.list / author_threads.list';

function ContextUnavailable({ locale }: { locale: Locale }) {
  return (
    <p role="status" data-profile-context="unavailable" className="text-sm text-muted-foreground">
      {m.profile_contribution_context_unavailable({}, { locale })}
    </p>
  );
}

function readingLabel(kind: ContributionKind, locale: Locale) {
  if (kind === 'reply') return m.rwprofileedits_read_reply({}, { locale });
  if (kind === 'review') return m.rwprofileedits_read_review({}, { locale });
  return m.rwprofileedits_read_discussion({}, { locale });
}

export function ContributionRow(props: {
  item: Record<string, unknown>;
  kind: ContributionKind;
  value: OverviewValue;
}) {
  const [visit, setVisit] = useState({ item: props.item, locale: props.value.locale, generation: 0 });
  if (visit.item !== props.item || visit.locale !== props.value.locale) {
    setVisit({ item: props.item, locale: props.value.locale, generation: visit.generation + 1 });
    return null;
  }
  return <ContributionVisit key={visit.generation} {...props} />;
}

/** Keep the public list usable when the clicked contribution or its exact destination has changed. */
export function ContributionReturnRecovery({
  rows,
  locale,
}: {
  rows: readonly Record<string, unknown>[];
  locale: string;
}) {
  const notice = useRef<HTMLParagraphElement>(null);
  const router = useRouter({ warn: false });
  const returned = useRef<RoutedContributionReturn>(undefined);
  const activeLocale = locales.find((candidate) => candidate === locale) ?? 'en';
  useEffect(() => {
    const restore = () => {
      if (!notice.current) return;
      if (router) returned.current = restoreRoutedContributionRecovery(router, notice.current, returned.current);
      if (!returned.current) restoreContributionRecovery(notice.current);
    };
    restore();
    window.addEventListener('pageshow', restore);
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('popstate', restore);
    };
  }, [rows, router]);
  return (
    <p
      ref={notice}
      hidden
      tabIndex={-1}
      role="status"
      data-slot="contribution-return-recovery"
      className="rounded-sm text-sm text-muted-foreground focus:outline-2 focus:outline-offset-4 focus:outline-ring"
    >
      {m.profile_contribution_return_recovered({}, { locale: activeLocale })}
    </p>
  );
}

function ContributionVisit({
  item,
  kind,
  value,
}: {
  item: Record<string, unknown>;
  kind: ContributionKind;
  value: OverviewValue;
}) {
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter({ warn: false });
  const contributionWindow = useContributionWindowRoute();
  const disclosure = useContext(ReadingDisclosureScope);
  const locale = locales.find((candidate) => candidate === value.locale) ?? 'en';
  const options = { locale };
  const id = key(item.id) ? item.id : '';
  const occurrence = contributionReturnOccurrence(item);
  useEffect(() => {
    if (!root.current || !id) return;
    const restore = () => {
      const row = root.current?.closest('li');
      if (row) restoreContribution(row, id);
    };
    restore();
    window.addEventListener('pageshow', restore);
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('popstate', restore);
    };
  }, [id, occurrence]);
  // Refuse replacement/hidden rows even if a stale composition contains their old authored fields.
  if (!publicItem(item) || (kind !== 'reply' && item.kind !== kind)) return null;
  const first =
    kind === 'reply'
      ? item
      : isRecord(item.firstPost) && (item.firstPost.threadId === undefined || item.firstPost.threadId === item.id)
        ? item.firstPost
        : undefined;
  const readable = first && publicItem(first) ? first : undefined;
  const document = readableDocument(readable?.body);
  const thread = kind === 'reply' && isRecord(item.thread) && item.thread.id === item.threadId ? item.thread : item;
  const title = typeof thread.title === 'string' && thread.title ? thread.title : m.threads_untitled({}, options);
  const href = contributionDestination(item, kind, locale);
  const conversation =
    kind === 'reply' && key(item.threadId)
      ? threadLocation(locale, threadAddress(item.threadId, thread.title))
      : undefined;
  const author = item.authorId === value.profile?.id ? value.profile : undefined;
  const authorName =
    author?.displayName || (author?.handle ? `@${author.handle}` : m.thread_author_unknown({}, options));
  const created = feedCardTime(typeof readable?.createdAt === 'string' ? readable.createdAt : null, locale);
  const review = kind === 'review' && isRecord(item.reviewContext) ? item.reviewContext : undefined;
  const suppliedParent = kind === 'reply' && isRecord(item.parentContext) ? item.parentContext : undefined;
  const parent =
    suppliedParent?.kind === 'reply' &&
    isRecord(suppliedParent.parent) &&
    (suppliedParent.parent.state === 'withheld' || (key(item.parentId) && suppliedParent.parent.id === item.parentId))
      ? suppliedParent
      : undefined;
  const activity = feedConversationActivity(item);
  const exact =
    readable && key(readable.id) && key(readable.revisionId)
      ? exactRevisionHref({ postId: readable.id, revisionId: readable.revisionId }, locale)
      : undefined;
  return (
    <ContentItem
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        const link = target.closest<HTMLAnchorElement>('a[href]');
        const destination = link?.getAttribute('href');
        if (!id || !link || !destination) return;
        if (
          router &&
          contributionWindow?.activitySearch &&
          (destination === href || destination === conversation) &&
          rememberRoutedContribution(router, event, link, { item: id, destination, occurrence })
        ) {
          event.preventDefault();
          void router.navigate({ href: destination });
          return;
        }
        rememberContribution(id, destination, window, occurrence);
      }}
      title={title}
      {...(href ? { href } : {})}
      {...(kind === 'reply' ? { primaryLinkLabel: m.profile_contribution_open_post({ title }, options) } : {})}
      headingLevel={3}
      context={
        <span data-profile-contribution-kind={kind} className="font-medium text-foreground">
          {href ? readingLabel(kind, locale) : feedCardKindLabel(kind, locale)}
        </span>
      }
      metadata={
        <div
          className="min-w-0 space-y-1"
          data-profile-contribution-id={id}
          data-profile-contribution-occurrence={occurrence}
        >
          <span className="flex min-w-0 flex-wrap items-center gap-x-2">
            <span>{m.home_card_by({}, options)}</span>
            {author?.handle ? (
              <a href={accountHref(locale, author.handle)} className={feedCardLinkClassName}>
                <bdi>{authorName}</bdi>
              </a>
            ) : (
              <bdi>{authorName}</bdi>
            )}
            {created ? <time dateTime={created.value}>{created.text}</time> : null}
            {conversation ? (
              <span data-profile-conversation className="min-w-0 max-w-full">
                <a
                  href={conversation}
                  aria-label={m.profile_contribution_open_thread({ title }, options)}
                  className={`${feedCardLinkClassName} ui-touch-target underline min-h-6`}
                >
                  {m.board_feed_open_thread({}, options)}
                </a>
              </span>
            ) : null}
            {kind === 'reply' && exact ? (
              <a href={exact} className={`${feedCardLinkClassName} ui-touch-target underline min-h-6`}>
                {m.rwprofilereply_revision({}, options)}
              </a>
            ) : null}
          </span>
          {kind === 'review' ? (
            <>
              {review ? (
                <PublicReviewDetails key={disclosure} context={review} locale={locale} />
              ) : (
                <ContextUnavailable locale={locale} />
              )}
              {review?.citation && isRecord(review.citation) && review.citation.state === 'available' ? (
                <p className="text-sm text-muted-foreground">
                  {m.profile_contribution_historical_citation({}, options)}
                </p>
              ) : null}
            </>
          ) : null}
          {activity.state === 'current' ? (
            <p data-slot="conversation-activity" className="text-sm text-muted-foreground">
              {m.board_thread_replies({ count: formatConversationReplyCount(activity.count, locale) }, options)}
              {activity.lastActivityAt ? (
                <>
                  {' '}
                  ·{' '}
                  <time dateTime={activity.lastActivityAt}>{feedCardTime(activity.lastActivityAt, locale)?.text}</time>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      }
      visual={
        author?.avatar ? (
          <div className="w-12 overflow-hidden rounded-full">
            <Cover
              subject={{ id: author.id, title: authorName, types: [] }}
              cover={author.avatar}
              suitability={value.reader.suitability}
              size="fill"
              ratio="1:1"
              src={coverSrc}
              decorative
            />
          </div>
        ) : undefined
      }
      preview={
        <div ref={root} className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
          {document ? (
            <div className="max-h-40 overflow-hidden" data-slot="excerpt">
              <DocumentValue document={document} lang={undefined} locale={locale} labels={value.labels} />
            </div>
          ) : null}
          {kind === 'reply' && key(item.threadId) ? (
            parent ? (
              <div className="min-w-0 border-s-2 ps-3 text-sm text-muted-foreground empty:hidden">
                <PublicReplyParent
                  key={disclosure}
                  context={parent}
                  locale={locale}
                  thread={threadAddress(item.threadId, thread.title)}
                />
              </div>
            ) : key(item.parentId) ? (
              <p data-profile-context="unavailable" className="text-sm text-muted-foreground">
                {m.rwprofilereply_parent({}, options)}
              </p>
            ) : null
          ) : null}
          {kind !== 'reply' && exact ? (
            <a href={exact} className={`${feedCardLinkClassName} ui-touch-target underline min-h-6`}>
              {m.exact_revision_heading({}, options)}
            </a>
          ) : null}
          <ContributionRowActions item={item} locale={locale} href={href} />
        </div>
      }
    />
  );
}
