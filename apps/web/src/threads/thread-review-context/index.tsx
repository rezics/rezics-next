import type { ReadingPageResponse } from '@rezics/client';
import { BOOK_REVIEW_QUESTION_ID, standardBookReviewRating } from '@rezics/composition';
import { ReviewScore } from '../../features/pages/book-rating-stars';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { recordedUnits } from '../review-rating-display';
import type { ThreadPost } from '../thread-page';
import { publishedCitationsForPost } from '../thread-page-context';

export type ThreadReviewContextValue = NonNullable<ReadingPageResponse['reviewContext']>;

/** Every reply has its own citation record. Only the opening revision describes this review. */
export function ThreadReviewContext({
  context,
  linkedSubjectId,
  thread,
  posts,
  locale,
}: {
  context: ThreadReviewContextValue | undefined;
  linkedSubjectId?: string | undefined;
  thread: { id: string; title: string | null };
  posts: readonly ThreadPost[];
  locale: string;
}) {
  if (!context || context.source.threadId !== thread.id) return null;
  const sourcePost = posts.find((post) => post.id === context.source.postId);
  if (
    !sourcePost ||
    sourcePost.availability !== 'available' ||
    context.source.revisionId === null ||
    sourcePost.threadId !== context.source.threadId ||
    sourcePost.revisionId !== context.source.revisionId
  )
    return null;

  const options = { locale: locale as never };
  const target = context.target;
  const subject = target.state === 'available' ? target.subject : undefined;
  const alreadyLinked = subject && linkedSubjectId === subject.id;
  const scores = publishedCitationsForPost(context, sourcePost)?.filter((item) => item.state === 'available');
  if (alreadyLinked && !scores?.length) return null;

  return (
    <section
      aria-label={m.thread_review_details_heading({}, options)}
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm [overflow-wrap:anywhere]"
      data-thread-review-context
    >
      {alreadyLinked ? null : subject ? (
        <a
          data-review-subject={subject.id}
          href={subjectHref({ id: subject.id, label: subject.label?.value ?? '' }, locale).href}
          className="inline-flex min-h-9 max-w-full items-center rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <bdi lang={subject.label?.language}>{subject.label?.value ?? m.subject_value_unlabelled({}, options)}</bdi>
        </a>
      ) : (
        <p role="status" data-review-target-state={target.state} className="text-muted-foreground">
          {target.state === 'absent'
            ? m.post_history_targets_absent({}, options)
            : target.state === 'withheld'
              ? m.post_history_target_concealed({}, options)
              : m.post_history_targets_failed({}, options)}
        </p>
      )}
      {scores?.length ? (
        <>
          <span className="text-muted-foreground">{m.review_rating_published({}, options)}</span>
          <ul
            role="list"
            aria-label={m.thread_provenance_rating({}, options)}
            data-review-citation-post={sourcePost.id}
            data-review-citation-revision={sourcePost.revisionId}
            className="contents"
          >
            {scores.map((citation) => {
              const question = citation.currentQuestion?.id === citation.questionId ? citation.currentQuestion : null;
              const stars = standardBookReviewRating(citation);
              return (
                <li
                  key={citation.questionId}
                  data-cited-value={citation.units}
                  className={stars === undefined ? 'min-w-0 basis-full tabular-nums' : undefined}
                >
                  {stars !== undefined ? (
                    <ReviewScore value={stars} locale={locale} />
                  ) : (
                    <>
                      {question ? (
                        <span className="block">
                          <span className="text-muted-foreground">
                            {m.thread_review_current_question({}, options)} ·{' '}
                          </span>
                          <bdi>{question.label}</bdi>
                        </span>
                      ) : citation.questionId === BOOK_REVIEW_QUESTION_ID ? (
                        <span className="block">{m.review_rating_global({}, options)}</span>
                      ) : null}
                      <strong>{recordedUnits(citation.units, locale)}</strong>
                      <span className="text-muted-foreground"> · {m.review_rating_scale_unknown({}, options)}</span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}
