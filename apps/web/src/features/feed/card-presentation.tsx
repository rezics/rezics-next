import { useId, useState, type ReactNode } from 'react';
import {
  BookOpenIcon,
  BoxesIcon,
  CircleUserRoundIcon,
  FileTextIcon,
  LibraryBigIcon,
  MessageCircleIcon,
  MessageSquareQuoteIcon,
  MessagesSquareIcon,
} from 'lucide-react';
import { Cover } from '@rezics/ui/cover';
import { Button } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { FeedItem } from '../pages/home-feed-read';
import { homeFollowingCollectionCover } from '../pages/home-feed-destination';
import { accountHref, subjectHref } from '../../subject/subject-href';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { threadLocation } from '../../threads/thread-href';
import { LanguageTag } from '../pages/values';
import { TextContentPreview } from './content-preview';

export type FeedCardKind = 'work' | 'subject' | 'discussion' | 'reply' | 'review' | 'collection' | 'account' | 'realm';

/** Classify admitted fields only. A catalogue Subject is not necessarily a creative work. */
export function feedCardKind(item: FeedItem): FeedCardKind {
  switch (item.destination.kind) {
    case 'collection':
      return 'collection';
    case 'realm':
      return 'realm';
    case 'account':
      return 'account';
    case 'post':
      return 'reply';
    case 'thread':
      return 'kind' in item.summary && item.summary.kind === 'review' ? 'review' : 'discussion';
    case 'subject':
      return 'creativeWork' in item.summary && item.summary.creativeWork ? 'work' : 'subject';
  }
}

const kindIcons = {
  work: BookOpenIcon,
  subject: FileTextIcon,
  discussion: MessagesSquareIcon,
  reply: MessageCircleIcon,
  review: MessageSquareQuoteIcon,
  collection: LibraryBigIcon,
  account: CircleUserRoundIcon,
  realm: BoxesIcon,
};

export function feedCardKindLabel(kind: FeedCardKind, locale: string): string {
  const options = { locale: locale as Locale };
  switch (kind) {
    case 'work':
      return m.home_card_kind_work({}, options);
    case 'subject':
      return m.home_card_kind_subject({}, options);
    case 'discussion':
      return m.home_card_kind_discussion({}, options);
    case 'reply':
      return m.home_card_kind_reply({}, options);
    case 'review':
      return m.home_feed_kind_review({}, options);
    case 'collection':
      return m.library_following_kind_collection({}, options);
    case 'account':
      return m.home_card_kind_account({}, options);
    case 'realm':
      return m.library_following_kind_realm({}, options);
  }
}

/** The supplied source branch is the entire explanation; no ranking rationale is implied. */
export function FeedCardContext({ item, kind, locale }: { item: FeedItem; kind: FeedCardKind; locale: string }) {
  const options = { locale: locale as Locale };
  const Icon = kindIcons[kind];
  const source =
    item.source === 'discovery'
      ? m.home_card_source_discovery({}, options)
      : item.source === 'following'
        ? m.home_card_source_following({}, options)
        : m.home_card_source_continue({}, options);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-feed-card-kind={kind}>
      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {kind === 'work' && 'type' in item.summary && item.summary.type === 'schema:Book'
          ? m.library_bangumi_medium_book({}, options)
          : feedCardKindLabel(kind, locale)}
      </span>
      <span className="sr-only" data-feed-card-source={item.source}>
        {source}
      </span>
    </div>
  );
}

export const feedCardLinkClassName =
  'inline-flex max-w-full items-center gap-2 [overflow-wrap:anywhere] text-foreground underline-offset-4 hover:underline ' +
  'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30';

// The stretched row link owns the image hit area. A withheld image keeps its own reveal button.
export function FeedCardVisual({ item, title }: { item: FeedItem; title: string }): ReactNode {
  const summary = item.summary;
  if ('label' in summary) {
    const cover = coverOf(summary);
    return (
      <div className="pointer-events-none w-22 sm:w-28 md:w-32 [&_button]:pointer-events-auto">
        <Cover subject={coverSubject(summary.id, title, summary)} cover={cover} size="fill" src={coverSrc} decorative />
      </div>
    );
  } else if ('avatar' in summary) {
    return (
      <div className="pointer-events-none w-16 overflow-hidden rounded-full sm:w-20 [&_button]:pointer-events-auto">
        <Cover
          subject={{ id: summary.id, title, types: [] }}
          cover={summary.avatar ? { ...summary.avatar, variants: [...summary.avatar.variants] } : null}
          ratio="1:1"
          size="fill"
          src={coverSrc}
          decorative
        />
      </div>
    );
  } else {
    // Discovery supplies a full card; a Following row can supply an admitted owner or member cover.
    const collection =
      item.source === 'discovery' && 'card' in summary ? summary.card : homeFollowingCollectionCover(item);
    if (!collection) return undefined;
    const cover = collection.cover;
    const kind = collection.presentationKindSource === 'owner' ? collection.presentationKind : null;
    return (
      <div
        className="pointer-events-none w-22 sm:w-28 md:w-32 [&_button]:pointer-events-auto"
        data-collection-cover-source={collection.coverSource}
      >
        <Cover
          subject={{ id: summary.id, title, types: kind ? [kind] : [] }}
          cover={cover ? { ...cover, variants: [...cover.variants] } : null}
          size="fill"
          src={coverSrc}
          decorative
        />
      </div>
    );
  }
}

/** The summary supplies plain text, not a document or permission to fetch one. */
export function FeedCardPreview({ item, locale }: { item: FeedItem; locale: string }) {
  const summary = item.summary;
  const text =
    'excerpt' in summary
      ? summary.excerpt
      : 'description' in summary
        ? summary.description
        : 'address' in summary && 'summary' in summary
          ? summary.summary
          : undefined;
  if (!text) return null;
  const className = 'max-w-prose whitespace-pre-line text-base leading-relaxed [overflow-wrap:anywhere]';
  if (item.destination.kind === 'thread' || item.destination.kind === 'post') {
    return <TextContentPreview className={className} text={text} locale={locale} />;
  }
  return (
    <p className={`line-clamp-4 ${className}`} data-feed-card-preview>
      <bdi>{text}</bdi>
    </p>
  );
}

/** The reviewed Subject is a secondary destination; its label keeps the supplied language. */
function ReviewedSubjectLink({
  id,
  title,
  language,
  locale,
}: {
  id: string;
  title: string | null;
  language?: string | null | undefined;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const label = title || m.subject_value_unlabelled({}, options);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2" data-feed-card-reviewed-subject>
      <span>{m.home_card_review_subject({}, options)}</span>
      <a
        href={subjectHref({ id, label }, locale).href}
        className={feedCardLinkClassName}
        {...(language ? { lang: language } : {})}
      >
        <bdi>{label}</bdi>
      </a>
    </span>
  );
}

export function feedReviewDetails(item: FeedItem, locale: string) {
  const citation = 'reviewContext' in item.summary ? item.summary.reviewContext?.citation : undefined;
  if (citation?.state !== 'available') return null;
  const options = { locale: locale as Locale };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 20 });
  return (
    <div className="text-sm [overflow-wrap:anywhere]">
      <p className="mb-2 font-medium">
        <bdi>{citation.question.label}</bdi>
      </p>
      {m.thread_provenance_vote(
        {
          units: number.format(citation.units),
          questionId: citation.question.id,
          revision: number.format(citation.voteRevision),
        },
        options,
      )}
      <span> · </span>
      {m.rating_question_revision({ revision: number.format(citation.question.revision) }, options)}
      <span> · </span>
      {m.subject_community_recorded_scale(
        {
          min: number.format(citation.question.scale.min),
          max: number.format(citation.question.scale.max),
          step: number.format(citation.question.scale.displayStep),
        },
        options,
      )}
    </div>
  );
}

/** Native review context stays independent of row kind and target disclosure. */
export function FeedCardSubjectContext({ item, locale }: { item: FeedItem; locale: string }) {
  const summary = item.summary;
  const options = { locale: locale as Locale };
  // Posts inherit review context from their containing thread without carrying a summary kind.
  const context = 'reviewContext' in summary ? summary.reviewContext : undefined;
  if (context) {
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 20 });
    const target = context.target;
    const citation = context.citation;
    return (
      <div className="flex min-w-0 flex-col gap-1" data-feed-card-review-context>
        {target.state === 'available' ? (
          <ReviewedSubjectLink
            id={target.subject.id}
            title={target.subject.label?.value ?? null}
            language={target.subject.label?.language}
            locale={locale}
          />
        ) : null}
        {citation.state === 'available' ? (
          <span
            className="min-w-0 [overflow-wrap:anywhere]"
            data-feed-review-citation
            data-question-id={citation.question.id}
            data-question-revision={citation.question.revision}
            data-vote-revision={citation.voteRevision}
            data-units={citation.units}
            data-question-grain={citation.question.grain}
            data-question-scale-min={citation.question.scale.min}
            data-question-scale-max={citation.question.scale.max}
            data-question-display-step={citation.question.scale.displayStep}
          >
            <bdi>{citation.question.label}</bdi>
            <span> · </span>
            {m.home_feed_review_cited_units({ units: number.format(citation.units) }, options)}
          </span>
        ) : citation.state === 'absent' ? null : (
          <span data-feed-review-citation="withheld">{m.post_history_score_concealed({}, options)}</span>
        )}
      </div>
    );
  }
  if ('kind' in summary && summary.kind === 'review') {
    // Search's public review summary supplies its reviewed Subject when native context is absent.
    const subject = 'subject' in summary ? summary.subject : null;
    return subject ? (
      <div className="flex min-w-0 flex-col gap-1" data-feed-card-review-context>
        <ReviewedSubjectLink id={subject.id} title={subject.title} locale={locale} />
      </div>
    ) : null;
  }
  return null;
}

type FeedCardOrigin = { key: string; isCurrent(): boolean };

/** Current immediate-parent context comes only from the native feed summary. */
export function FeedCardParentContext({
  item,
  locale,
  origin,
}: {
  item: FeedItem;
  locale: string;
  origin?: FeedCardOrigin;
}) {
  const [revealed, setRevealed] = useState(false);
  const excerptId = useId();
  const { destination, key, summary } = item;
  if (
    destination.kind !== 'post' ||
    key.owner !== 'content' ||
    key.kind !== 'post' ||
    key.id !== summary.id ||
    destination.id !== summary.id ||
    destination.postId !== summary.id ||
    !('threadId' in summary) ||
    destination.threadId !== summary.threadId ||
    !('parentContext' in summary)
  )
    return null;
  const context = summary.parentContext;
  if (!context || context.kind !== 'reply') return null;
  const parent = context.parent;
  const options = { locale: locale as Locale };
  if (parent.state === 'withheld')
    return <p data-feed-card-parent="withheld">{m.thread_reply_parent_unavailable({}, options)}</p>;

  const parentHref = threadLocation(
    locale,
    { id: destination.threadId, title: destination.title },
    undefined,
    parent.id,
  );
  if (parent.state === 'removed')
    return (
      <p data-feed-card-parent="removed">
        <a href={parentHref} className={feedCardLinkClassName} data-feed-card-parent-post>
          {m.thread_reply_parent_deleted({}, options)}
        </a>
      </p>
    );
  const exactHref = exactRevisionHref({ postId: parent.id, revisionId: parent.revisionId }, locale);
  const authorName =
    parent.author?.displayName ||
    (parent.author?.handle ? `@${parent.author.handle}` : m.thread_author_unknown({}, options));
  const authorHandle = parent.author?.handle;
  const current = () => origin?.isCurrent() ?? true;
  const excerptVisible = !parent.spoiler || (revealed && current());
  return (
    <section className="flex min-w-0 flex-col gap-1" data-feed-card-parent="available">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span>{m.thread_reply_parent({}, options)}</span>
        <LanguageTag lang={parent.language} locale={locale} />
      </span>
      {parent.author ? (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2" data-feed-card-parent-author={parent.author.id}>
          {authorHandle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(authorHandle) ? (
            <a href={accountHref(locale, authorHandle)} className={feedCardLinkClassName}>
              <bdi>{authorName}</bdi>
            </a>
          ) : (
            <bdi>{authorName}</bdi>
          )}
        </span>
      ) : null}
      {parent.excerpt ? (
        <>
          {parent.spoiler ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ui-control-sm"
              aria-expanded={excerptVisible}
              aria-controls={excerptVisible ? excerptId : undefined}
              disabled={!current()}
              onClick={() => {
                if (current()) setRevealed((value) => !value);
              }}
            >
              {excerptVisible ? m.subject_spoiler_hide({}, options) : m.thread_reveal_spoiler({}, options)}
            </Button>
          ) : null}
          {excerptVisible ? (
            <p
              id={excerptId}
              className="whitespace-pre-line [overflow-wrap:anywhere]"
              lang={parent.language ?? undefined}
            >
              <bdi>{parent.excerpt}</bdi>
            </p>
          ) : null}
        </>
      ) : null}
      <span className="flex min-w-0 flex-wrap gap-x-2">
        <a href={parentHref} className={feedCardLinkClassName} data-feed-card-parent-post>
          {m.thread_reply_parent_view({}, options)}
        </a>
        <a
          href={exactHref}
          className={feedCardLinkClassName}
          aria-label={`${m.thread_reply_parent_view({}, options)} ${parent.revisionId}`}
          data-feed-card-parent-revision={parent.revisionId}
        >
          <bdi>{parent.revisionId}</bdi>
        </a>
      </span>
    </section>
  );
}
