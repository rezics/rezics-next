import { FeedCardHeader } from '@rezics/ui/feed-card';
import { ActivityTime } from '@rezics/ui/relative-time';
import { FollowSignIn } from '../../library/follow-sign-in';
import { createContext, useContext, useRef, type ReactNode } from 'react';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { Star } from 'lucide-react';
import { TextContentPreview } from '../feed/content-preview';
import { DocumentBody } from '../../document-body';
import { m } from '../../paraglide/messages.js';
import { meaningExcerpt } from '../../ratings/question-presentation';
import { isMentionHandle } from '../../kernel/mention-handles';
import { useSession } from '../../session/query';
import { PostAuthorFollow } from '../../threads/post-author-follow';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { recordedUnits } from '../../threads/review-rating-display';
import type { CommunityThread } from './subject-community';
import { SelectedReviewQuestion } from './subject-review-criteria';
import { SpoilerBlur } from './values';
import { Byline } from '../../threads/byline';
import type { PageAuthor, PageAuthors } from '../../identity/read-contract';
import { documentExcerpt } from './document-excerpt';
import { linkClass } from './shared';
import { ReviewScore } from './book-rating-stars';
import { BOOK_REVIEW_QUESTION_ID, standardBookReviewRating } from '@rezics/composition';

type ReviewProfile = {
  authorId: string;
  reviewCount?: number;
  followerCount?: (following: boolean) => number;
};

export const SubjectReviewProfileContext = createContext<Readonly<Record<string, ReviewProfile>> | undefined>(
  undefined,
);

const disclosureClass =
  'w-fit cursor-pointer rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11';

function SubjectReviewBody({ thread, href, locale }: { thread: CommunityThread; href: string; locale: string }) {
  const native = thread.nativeCard;
  if (native && !native.presentation) return null;
  const options = { locale: locale as never };
  const media = native?.media ?? thread.card?.media;
  const body = thread.reviewBody;
  if (!body && !thread.summary && !media?.length && !thread.reviewBodyTruncated) return null;

  // The row already has the admitted rich review. Keep photos in one stable strip in both states.
  const preview = body
    ? documentExcerpt(body, 2048, {
        maxParagraphs: Infinity,
        paragraphSeparator: '\n',
        plain: true,
        gallery: true,
      })
    : { text: thread.summary, complete: true };
  const text = preview.text.replace(/\n\s*\n/gu, '\n');
  const content = (
    <div data-content-item-slot="preview" className="min-w-0 space-y-2">
      {(text || !preview.complete) && (
        <TextContentPreview
          text={text}
          locale={locale}
          language={native?.presentation?.language ?? undefined}
          rich={
            body
              ? {
                  complete: preview.complete,
                  body: (
                    <div className="min-w-0 whitespace-normal">
                      <DocumentBody
                        linkedVideos={
                          thread.reviewPostId && thread.postRevisionId
                            ? { threadId: thread.id, postId: thread.reviewPostId, revisionId: thread.postRevisionId }
                            : false
                        }
                        document={body}
                        locale={locale}
                        className="mx-0! min-w-0 max-w-none! overflow-x-auto text-base! leading-[1.55]! wrap-anywhere [&_p]:my-0!"
                        renderImage={() => null}
                      />
                    </div>
                  ),
                }
              : undefined
          }
        />
      )}
      {media?.length ? <PostImageGallery images={media} locale={locale} /> : null}
      {thread.reviewBodyTruncated && (
        <a data-book-review-return="excerpt" className={disclosureClass} href={href}>
          {m.home_card_open({ title: thread.title ?? m.threads_untitled({}, options) }, options)}
        </a>
      )}
    </div>
  );
  if (!native?.presentation?.spoiler) return content;
  return (
    <SpoilerBlur
      label={m.subject_spoiler_show({}, options)}
      hideLabel={m.subject_spoiler_hide({}, options)}
      defer
      placeholder={text ? <p className="line-clamp-5 whitespace-pre-line wrap-anywhere">{text}</p> : null}
    >
      {content}
    </SpoilerBlur>
  );
}

function GuestReviewFollow({ handle, render }: { handle: string; render: (button: ReactNode) => ReactNode }) {
  const session = useSession();
  return render(session.state === 'signed-out' ? <FollowSignIn author={handle} full /> : null);
}

export function SubjectReviewRow({
  followReader,
  source,
  thread,
  author,
  peers,
  href,
  locale,
  now,
  menu,
  actions,
  headingLevel,
}: {
  followReader?: { viewerId: string | null; isCurrent: () => boolean } | undefined;
  source?: ReactNode;
  thread: CommunityThread;
  author?: PageAuthor | undefined;
  peers: PageAuthors;
  href: string;
  locale: string;
  now: string;
  menu?: ReactNode;
  actions: ReactNode;
  headingLevel: 2 | 3;
}) {
  const identity = useRef<HTMLDivElement>(null);
  const follow = useRef<HTMLDivElement>(null);
  const suppliedProfile = useContext(SubjectReviewProfileContext)?.[thread.id];
  const profile =
    author && author.state !== 'deleted' && author.handle && author.id === suppliedProfile?.authorId
      ? suppliedProfile
      : undefined;
  const options = { locale: locale as never };
  const count = new Intl.NumberFormat(locale);
  function byline(button: ReactNode, following = false) {
    const followers = profile?.followerCount?.(following);
    const stats = [
      profile?.reviewCount === undefined
        ? null
        : profile.reviewCount === 1
          ? m.subject_review_profile_one_review({}, options)
          : m.subject_review_profile_reviews({ count: count.format(profile.reviewCount) }, options),
      followers === undefined
        ? null
        : (followers === 1 ? m.book_overview_author_follower : m.subject_review_profile_followers)(
            { count: count.format(followers) },
            options,
          ),
    ].filter((value) => value !== null);
    return (
      <div
        ref={identity}
        data-slot="community-native-author"
        className="flex w-full min-w-0 items-center gap-2 self-start pe-11 @min-[38rem]/review:gap-3 @min-[38rem]/review:pe-0 @min-[38rem]/review:w-40 @min-[38rem]/review:flex-col @min-[38rem]/review:items-start"
      >
        <Byline
          author={author}
          peers={peers}
          createdAt={thread.createdAt}
          now={now}
          showTime={false}
          locale={locale}
          review={{ stats }}
          previewAction={button}
          className="flex-1 @min-[38rem]/review:w-full @min-[38rem]/review:flex-auto [&_[data-slot=avatar]]:size-11 @min-[38rem]/review:[&_[data-slot=avatar]]:size-13"
        />
        <ActivityTime
          className="shrink-0 text-sm text-muted-foreground"
          value={thread.publishedAt ?? thread.createdAt}
          now={now}
          locale={locale}
          inspect
        />
        {button && (
          <div ref={follow} className="shrink-0 @max-[18rem]/review:hidden @min-[38rem]/review:[&>*]:min-w-28">
            {button}
          </div>
        )}
      </div>
    );
  }
  return (
    <ContentItemFrame
      data-slot="subject-review"
      className="@container/review relative flex min-w-0 flex-wrap gap-x-7 gap-y-2 py-3 sm:py-4"
    >
      {author &&
      thread.nativeCard?.author !== null &&
      author.id === thread.authorId &&
      author.state !== 'deleted' &&
      isMentionHandle(author.handle) ? (
        followReader ? (
          <PostAuthorFollow
            {...followReader}
            authorId={author.id}
            handle={author.handle}
            render={byline}
            returnFocus={() => {
              const button = follow.current?.querySelector('button');
              return button?.getClientRects().length ? button : (identity.current?.querySelector('a') ?? null);
            }}
          />
        ) : (
          <GuestReviewFollow handle={author.handle} render={byline} />
        )
      ) : (
        byline(null)
      )}
      <div data-slot="subject-review-content" className="w-full min-w-0 space-y-3 @min-[38rem]/review:flex-1">
        <FeedCardHeader
          menu={
            menu && (
              <div className="absolute end-0 top-3 flex max-w-full flex-wrap items-center justify-end sm:top-4 @min-[38rem]/review:contents">
                {menu}
              </div>
            )
          }
        >
          <div
            data-slot="subject-review-metadata"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 empty:hidden"
          >
            {source && <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">{source}</div>}
            <SubjectReviewScore thread={thread} locale={locale} />
          </div>
        </FeedCardHeader>
        {thread.title && (
          <ContentItemHeading
            level={headingLevel}
            className="min-w-0 text-base leading-snug font-semibold wrap-anywhere"
          >
            <ContentItemTitleLink
              data-book-review-return=""
              stretch={false}
              className={`${linkClass} inline-flex items-center underline-offset-4 hover:underline pointer-coarse:min-h-11`}
              href={href}
            >
              {thread.title}
            </ContentItemTitleLink>
          </ContentItemHeading>
        )}
        <SubjectReviewBody key={thread.postRevisionId ?? thread.summary} thread={thread} href={href} locale={locale} />
        {!thread.title && (
          <a data-book-review-return="" className={`${linkClass} inline-block text-sm`} href={href}>
            {m.board_feed_open_thread({}, options)}
          </a>
        )}
        <ListRowControl
          data-content-item-slot="actions"
          className="flex w-full min-w-0 items-center gap-2 empty:hidden"
        >
          {actions}
        </ListRowControl>
      </div>
    </ContentItemFrame>
  );
}

function SubjectReviewScore({ thread, locale }: { thread: CommunityThread; locale: string }) {
  if (thread.matchedCitation !== undefined) return <MatchedReviewScore thread={thread} locale={locale} />;
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const stars = thread.bookRating ?? standardBookReviewRating(thread.voteCitation);
  if (stars !== undefined) return <ReviewScore value={stars} locale={locale} />;
  const citation = thread.card?.citation;
  const recorded = citation?.state === 'available' ? citation.recorded : thread.voteCitation;
  if (!recorded) return null;
  const units = number.format(recorded.units);
  if (citation?.state !== 'available') {
    return (
      <span data-slot="review-score" className="text-sm tabular-nums">
        {m.home_feed_review_cited_units({ units }, options)}
      </span>
    );
  }
  const scale = number.format(citation.question.scale.max);
  return (
    <span
      data-slot="review-score"
      title={m.thread_provenance_rating({}, options)}
      className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums [&_svg]:text-brand"
    >
      <Star aria-hidden="true" className="size-3.5 fill-current" />
      <span className="sr-only">{m.thread_provenance_rating({}, options)}</span>
      <span>
        {units}
        <span className="font-normal"> / {scale}</span>
      </span>
    </span>
  );
}

function MatchedReviewScore({ thread, locale }: { thread: CommunityThread; locale: string }) {
  const current = useContext(SelectedReviewQuestion);
  const options = { locale: locale as never };
  const match = thread.matchedCitation;
  const overall = standardBookReviewRating(match);
  if (overall !== undefined) return <ReviewScore value={overall} locale={locale} />;
  if (!match || match.questionId === BOOK_REVIEW_QUESTION_ID)
    return (
      <span className="text-sm text-muted-foreground">{m.subject_community_citation_unavailable({}, options)}</span>
    );

  // A historical card describes the opening's primary citation only. A filter can match any of its citations.
  const citation = thread.card?.citation;
  const historical =
    citation?.state === 'available' &&
    citation.recorded.questionId === match.questionId &&
    citation.recorded.units === match.units &&
    citation.recorded.revision === match.revision
      ? citation.question
      : undefined;
  const number = new Intl.NumberFormat(locale);
  return (
    <div data-slot="review-score" className="min-w-0 space-y-0.5 text-sm wrap-anywhere">
      <p>
        {historical ? (
          <bdi>{historical.label}</bdi>
        ) : current?.id === match.questionId ? (
          <>
            {m.thread_review_current_question({}, options)} ·{' '}
            <bdi>{current.meaning ? meaningExcerpt(current.meaning) : current.label}</bdi>
          </>
        ) : (
          m.subject_book_review_filtered({}, options)
        )}
      </p>
      <p className="tabular-nums">
        {historical ? (
          <strong>
            {number.format(match.units)} / {number.format(historical.scale.max)}
          </strong>
        ) : (
          <>
            <strong>{recordedUnits(match.units, locale)}</strong>
            <span className="text-muted-foreground"> · {m.review_rating_scale_unknown({}, options)}</span>
          </>
        )}
      </p>
    </div>
  );
}
