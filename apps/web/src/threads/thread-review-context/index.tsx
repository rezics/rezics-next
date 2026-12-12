import { STANDARD_QUESTION_ID } from '../review-vote';
import type { ReadingPageResponse } from '@rezics/client';
import { slug } from '@rezics/definitions/slug';
import { exactRevisionHref } from '../exact-revision-href';
import type { ThreadPost } from '../thread-page';
import { threadLocation } from '../thread-href';
import { ConversationInspection } from '../conversation-presentation';
import { m } from '../../paraglide/messages.js';

function reviewSubjectHref(id: string, label: string, locale: string): string {
  return `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}/${slug(label)}`;
}

export type ThreadReviewContextValue = NonNullable<ReadingPageResponse['reviewContext']>;

/** Subject and published value are reading context. Exact citation operands remain inspectable as supplied. */
export function ThreadReviewContext({
  context,
  linkedSubject,
  thread,
  posts,
  cursor,
  placeReturn,
  locale,
}: {
  context: ThreadReviewContextValue | undefined;
  linkedSubject?: { id: string; title: string | null } | undefined;
  thread: { id: string; title: string | null };
  posts: readonly ThreadPost[];
  cursor?: string | null | undefined;
  placeReturn?: string | undefined;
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
  const format = new Intl.NumberFormat(locale).format;
  const target = context.target;
  const subject =
    target.state === 'available'
      ? {
          id: target.subject.id,
          label: target.subject.label?.value ?? m.subject_value_unlabelled({}, options),
          language: target.subject.label?.language,
        }
      : undefined;

  const alreadyLinked = subject && linkedSubject?.id === subject.id && linkedSubject.title === subject.label;
  const items = context.citations.state === 'current' ? context.citations.items : [];
  if (alreadyLinked && !items.length) return null;

  return (
    <section
      aria-label={m.thread_review_details_heading({}, options)}
      className="min-w-0 space-y-3 rounded-xl border-s-2 border-primary/40 bg-muted/30 px-4 py-3 text-sm [overflow-wrap:anywhere]"
      data-thread-review-context
    >
      {alreadyLinked ? null : subject ? (
        <div className="min-w-0" data-review-subject={subject.id}>
          <a
            href={reviewSubjectHref(subject.id, subject.label, locale)}
            className="inline-flex max-w-full items-center font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <bdi lang={subject.language}>
              {m.thread_review_details_selected_subject({ title: subject.label }, options)}
            </bdi>
          </a>
        </div>
      ) : (
        <p role="status" data-review-target-state={target.state}>
          {target.state === 'absent'
            ? m.post_history_targets_absent({}, options)
            : target.state === 'withheld'
              ? m.post_history_target_concealed({}, options)
              : m.post_history_targets_failed({}, options)}
        </p>
      )}
      {items.length ? (
        <ol className="m-0 list-none space-y-3" data-review-citations>
          {items.map((item) => {
            const post = posts.find((candidate) => candidate.id === item.postId && candidate.threadId === thread.id);
            const readablePost = post?.availability === 'available' ? post : undefined;
            const exactPost =
              readablePost && item.sourceRevisionId !== null && readablePost.revisionId === item.sourceRevisionId
                ? readablePost
                : undefined;
            const citations = item.citations ?? [item.citation];
            const available = exactPost ? citations.filter((entry) => entry.state === 'available') : [];
            return (
              <li
                key={`${item.postId}:${item.sourceRevisionId ?? 'unknown'}`}
                data-review-citation-post={item.postId}
                data-review-citation-revision={exactPost?.revisionId}
                className="min-w-0"
              >
                {available.length && exactPost ? (
                  <div className="space-y-2">
                    <ul className="space-y-2" aria-label={m.thread_provenance_rating({}, options)}>
                      {available.map((citation) => {
                        const question = citation.currentQuestion;
                        return (
                          <li key={citation.questionId} data-cited-value={citation.units} className="min-w-0">
                            <strong className="tabular-nums">
                              {m.home_feed_review_cited_units({ units: format(citation.units) }, options)}
                            </strong>
                            {question?.id === citation.questionId ? (
                              <p>
                                <span className="text-muted-foreground">
                                  {m.thread_review_current_question({}, options)}
                                </span>
                                {' · '}
                                <bdi>{question.label}</bdi>
                              </p>
                            ) : citation.questionId === STANDARD_QUESTION_ID ? (
                              <span> · {m.review_rating_global({}, options)}</span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                    <ConversationInspection label={m.conversation_inspect_citation({}, options)}>
                      <a
                        href={exactRevisionHref({ postId: item.postId, revisionId: exactPost.revisionId }, locale)}
                        className="inline-flex max-w-full items-center underline underline-offset-4"
                      >
                        {m.exact_revision_heading({}, options)}
                      </a>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {m.search_review_historical_question_unavailable({}, options)}
                      </p>
                      {available.map((citation) => {
                        const question = citation.currentQuestion;
                        return (
                          <div key={citation.questionId} className="space-y-1">
                            <p>
                              {available.length > 1 ? (
                                <>{m.home_feed_review_cited_units({ units: format(citation.units) }, options)} · </>
                              ) : null}
                              {m.thread_review_vote_revision({ revision: format(citation.voteRevision) }, options)}
                            </p>
                            <p>
                              {m.post_history_question({}, options)}{' '}
                              <bdi dir="ltr" className="select-all font-mono text-xs">
                                {citation.questionId}
                              </bdi>
                            </p>
                            {question?.id === citation.questionId ? (
                              <p className="text-muted-foreground">
                                {available.length > 1 ? <bdi>{question.label} · </bdi> : null}
                                {m.thread_review_current_scale({ revision: format(question.revision) }, options)}
                                {' · '}
                                {m.post_history_scale_value(
                                  {
                                    min: format(question.scale.min),
                                    max: format(question.scale.max),
                                    step: format(question.scale.displayStep),
                                  },
                                  options,
                                )}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </ConversationInspection>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      {item.citation.state === 'absent'
                        ? m.thread_review_citation_absent({}, options)
                        : item.citation.state === 'withheld'
                          ? m.post_history_score_concealed({}, options)
                          : m.subject_community_citation_unavailable({}, options)}
                    </span>
                    {readablePost ? (
                      <a
                        href={threadLocation(
                          locale,
                          thread,
                          cursor ?? undefined,
                          readablePost.id,
                          undefined,
                          placeReturn,
                        )}
                        className="inline-flex items-center underline underline-offset-4"
                      >
                        {m.thread_posts_heading({}, options)}
                      </a>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
