import { RecordedVote } from '../../threads/recorded-vote';
import { lazy, type ReactNode } from 'react';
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
import { Cover, type CoverRatio } from '@rezics/ui/cover';
import { SpoilerBlur } from '@rezics/ui/spoiler-blur';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { FeedItem } from '../pages/home-feed-read';
import { homeFollowingCollectionCover } from '../pages/home-feed-destination';
import { ReviewedSubjectLink, RecordedRating } from '../../threads/review-attribution';
import { accountHref } from '../../subject/subject-href';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { threadLocation } from '../../threads/thread-href';
import { LanguageTag } from '../pages/values';
import { TextContentPreview } from './content-preview';
import { admittedFeedWorkId } from './home-work-library/contract';

const AboutArticle = lazy(() => import('../../threads/about-article'));

export type FeedCardKind =
  | 'work'
  | 'subject'
  | 'discussion'
  | 'post'
  | 'reply'
  | 'review'
  | 'collection'
  | 'account'
  | 'realm';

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
      return 'parentContext' in item.summary && item.summary.parentContext?.kind === 'reply' ? 'reply' : 'post';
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
  post: FileTextIcon,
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
    case 'post':
      return m.own_drafts_post({}, options);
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

export function feedCardLabel(item: FeedItem, locale: string, kind = feedCardKind(item)) {
  return kind === 'work' && 'type' in item.summary && item.summary.type === 'schema:Book'
    ? m.library_bangumi_medium_book({}, { locale: locale as Locale })
    : feedCardKindLabel(kind, locale);
}

/** The supplied source branch is the entire explanation; no ranking rationale is implied. */
export function FeedCardContext({
  item,
  kind,
  locale,
  mixed,
}: {
  item: FeedItem;
  kind: FeedCardKind;
  locale: string;
  mixed: boolean;
}) {
  const options = { locale: locale as Locale };
  const Icon = kindIcons[kind];
  const source =
    item.source === 'discovery'
      ? m.home_card_source_discovery({}, options)
      : item.source === 'following'
        ? m.home_card_source_following({}, options)
        : m.home_continue_heading({}, options);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-feed-card-kind={kind}>
      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {feedCardLabel(item, locale, kind)}
      </span>
      {mixed && (
        <span className="text-xs text-muted-foreground" data-feed-card-source={item.source}>
          {source}
        </span>
      )}
    </div>
  );
}

export const feedCardLinkClassName =
  'inline-flex max-w-full items-center gap-2 [overflow-wrap:anywhere] text-foreground underline-offset-4 hover:underline ' +
  'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30';

// The stretched row link owns the image hit area. A withheld image keeps its own reveal button.
export function FeedCardVisual({
  item,
  title,
  wide = false,
  frame,
}: {
  item: FeedItem;
  title: string;
  wide?: boolean;
  frame?: CoverRatio | 'artwork' | undefined;
}): ReactNode {
  const summary = item.summary;
  if ('label' in summary) {
    const cover = coverOf(summary);
    return (
      <div
        className={
          wide
            ? 'pointer-events-none mt-3 w-full [&_button]:pointer-events-auto'
            : item.source !== 'continue' && summary.creativeWork
              ? 'pointer-events-none w-20 @min-[22rem]/content-item:w-24 @min-[32rem]/content-item:w-26 [&_button]:pointer-events-auto'
              : 'pointer-events-none w-18 @min-[32rem]/content-item:w-26 [&_button]:pointer-events-auto'
        }
      >
        <Cover
          subject={coverSubject(summary.id, title, summary)}
          cover={cover}
          size="fill"
          src={coverSrc}
          {...(frame ? { ratio: frame } : {})}
          {...(wide ? { frameClassName: 'rounded-xl' } : {})}
          decorative
        />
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
        className="pointer-events-none w-18 @min-[32rem]/content-item:w-26 [&_button]:pointer-events-auto"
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

/** The official Post and the one-line work description are independent of the title. */
export function feedCardText(item: FeedItem) {
  const summary = item.summary;
  if ('label' in summary) {
    if (item.source === 'continue') return;
    if (admittedFeedWorkId(item) && summary.about?.text) return summary.about.text;
    const description = summary.description?.value.trim();
    return description === summary.label?.value.trim() ? undefined : description;
  }
  if ('excerpt' in summary) return summary.excerpt;
  if ('description' in summary) return summary.description;
  if ('address' in summary) return summary.summary;
}

/** An official opening takes visual priority, but a disclosed synopsis still
 * supplies the reader's topic phrases. No extra Subject read is necessary. */
export function feedTuningText(item: FeedItem) {
  const text = feedCardText(item);
  const summary = item.summary;
  if (item.source !== 'continue' && 'label' in summary && summary.about?.text && admittedFeedWorkId(item)) {
    const synopsis = summary.description?.value.trim();
    if (synopsis && synopsis !== text && synopsis !== summary.label?.value.trim()) return [synopsis, text].join('\n');
  }
  return text;
}

export function FeedCardPreview({ item, locale }: { item: FeedItem; locale: string }) {
  const text = feedCardText(item);
  const className = 'max-w-prose text-pretty whitespace-pre-line text-base leading-relaxed [overflow-wrap:anywhere]';
  const summary = item.summary;
  const work = item.source !== 'continue' && admittedFeedWorkId(item);
  if (work && 'label' in summary) {
    const about = summary.about;
    const language = about?.text ? about.language : summary.description?.language;
    const revision = about?.revision;
    if (!text && !revision) return null;
    return (
      <TextContentPreview
        key={revision ? `${revision.postId}/${revision.revisionId}` : text}
        className={className}
        text={text ?? ''}
        locale={locale}
        language={language}
        expanded={
          revision &&
          about && (
            <div className="max-w-prose text-base leading-relaxed" data-feed-work-body>
              <AboutArticle
                bodyOnly
                selection={{ ...revision, language: about.language, owner: { kind: 'subject', id: work } }}
              >
                <p role="status">{m.exact_revision_loading({}, { locale: locale as Locale })}</p>
              </AboutArticle>
            </div>
          )
        }
      />
    );
  }
  if (!text) return null;
  if (item.destination.kind === 'thread' || item.destination.kind === 'post') {
    return <TextContentPreview className={className} text={text} locale={locale} />;
  }
  return (
    <p
      className={`line-clamp-4 ${className}`}
      data-feed-card-preview
      lang={'label' in summary ? summary.description?.language : undefined}
    >
      <bdi>{text}</bdi>
    </p>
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
      <RecordedVote
        units={number.format(citation.units)}
        questionId={citation.question.id}
        revision={number.format(citation.voteRevision)}
        locale={locale}
      />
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
    const target = context.target;
    const citation = context.citation;
    return (
      <div className="flex min-w-0 flex-col gap-1" data-feed-card-review-context>
        {target.state === 'available' ? (
          <ReviewedSubjectLink
            id={target.subject.id}
            type={target.subject.kind}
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
            {item.key.kind === 'post' ? <span className="me-2">{m.home_card_review_rating({}, options)}</span> : null}
            <RecordedRating
              questionId={citation.question.id}
              label={citation.question.label}
              scale={citation.question.scale}
              units={citation.units}
              locale={locale}
            />
          </span>
        ) : citation.state === 'absent' ? null : (
          <span data-feed-review-citation="withheld">{m.post_history_score_concealed({}, options)}</span>
        )}
      </div>
    );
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
  const passage = parent.excerpt ? (
    <p className="whitespace-pre-line [overflow-wrap:anywhere]" lang={parent.language ?? undefined}>
      <bdi>{parent.excerpt}</bdi>
    </p>
  ) : null;
  return (
    <section
      className="mt-3 flex min-w-0 flex-col gap-1 border-s-2 ps-3 text-sm text-muted-foreground"
      data-feed-card-parent="available"
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <a href={parentHref} className={feedCardLinkClassName} data-feed-card-parent-post>
          {m.thread_branch_parent_destination({}, options)}
        </a>
        {parent.author ? (
          <span data-feed-card-parent-author={parent.author.id}>
            <span aria-hidden="true" className="me-2">
              ·
            </span>
            {authorHandle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(authorHandle) ? (
              <a href={accountHref(locale, authorHandle)} className={feedCardLinkClassName}>
                <bdi>{authorName}</bdi>
              </a>
            ) : (
              <bdi>{authorName}</bdi>
            )}
          </span>
        ) : null}
        {'publishedByDelegate' in parent && parent.publishedByDelegate === true && (
          <span>{m.publishing_byline({}, options)}</span>
        )}
        <LanguageTag lang={parent.language} locale={locale} />
      </span>
      {passage && parent.spoiler ? (
        <SpoilerBlur
          defer
          key={JSON.stringify([origin?.key, locale, parent.id, parent.revisionId, parent.excerpt])}
          label={m.thread_reveal_spoiler({}, options)}
          hideLabel={m.subject_spoiler_hide({}, options)}
          disabled={!current()}
          canReveal={current}
        >
          {passage}
        </SpoilerBlur>
      ) : (
        passage
      )}
      <a
        href={exactHref}
        className={feedCardLinkClassName + ' w-fit'}
        data-feed-card-parent-revision={parent.revisionId}
      >
        {m.exact_revision_heading({}, options)}
      </a>
    </section>
  );
}
