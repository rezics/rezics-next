import { CircleCheckIcon } from 'lucide-react';
import { useAnswerOpening } from '../../threads/answer-origin';
import { acceptedAnswerLabels } from '../../threads/accepted-answer-labels';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { RecordedVote } from '../../threads/recorded-vote';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { PublicReplyParent } from '../feed/card-attribution';
import type { CommunityKind, CommunityThread } from './subject-community';
import { CommunityRecordedCitation } from './subject-community-card-view';

/** Incomplete citation provenance stays unavailable instead of borrowing current context. */
export function SubjectCommunityPreview({
  kind,
  thread,
  locale,
  subjectReturn,
  isCurrent,
}: {
  subjectReturn?: string | undefined;
  isCurrent?: (() => boolean) | undefined;
  kind: CommunityKind;
  thread: CommunityThread;
  locale: string;
}) {
  const options = { locale: locale as never };
  const remember = useAnswerOpening();
  const answer = kind === 'discussion' && thread.nativeCard?.acceptedAnswer;
  if (kind === 'discussion' && !answer && !thread.parentContext) return null;
  const target = thread.reviewTarget;
  const citation = thread.voteCitation;
  const recorded = thread.card?.citation;
  return (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]" data-slot="subject-community-preview">
      {kind === 'review' ? (
        <>
          <CommunityReviewTarget thread={thread} locale={locale} />
          <div
            data-slot="review-citation"
            data-state={
              recorded?.state === 'available'
                ? 'available'
                : recorded?.state === 'absent' || citation === null
                  ? 'unscored'
                  : 'unavailable'
            }
          >
            {recorded && recorded.state !== 'withheld' ? (
              <CommunityRecordedCitation citation={recorded} locale={locale} licence={thread.licence} />
            ) : citation ? (
              <div className="space-y-2 text-sm">
                <p
                  data-slot="community-recorded-citation"
                  data-question-id={citation.questionId}
                  data-vote-revision={citation.revision}
                  data-units={citation.units}
                >
                  <RecordedVote
                    units={new Intl.NumberFormat(locale).format(citation.units)}
                    questionId={citation.questionId}
                    revision={new Intl.NumberFormat(locale).format(citation.revision)}
                    locale={locale}
                  />
                </p>
                <p role="status" className="text-muted-foreground">
                  {m.search_review_historical_question_unavailable({}, options)}
                </p>
              </div>
            ) : (
              <p role={citation === null ? undefined : 'status'} className="text-sm text-muted-foreground">
                {citation === null
                  ? m.thread_provenance_unscored({}, options)
                  : m.subject_community_citation_unavailable({}, options)}
              </p>
            )}
          </div>
        </>
      ) : null}
      {answer && (
        <div className="mt-2 border-s-2 border-primary ps-3 text-sm leading-relaxed">
          <a
            data-slot="subject-accepted-answer"
            className="ui-touch-target inline-flex min-h-9 items-center gap-1.5 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href={exactRevisionHref(answer, locale)}
            onClick={(event) => {
              if (isCurrent?.()) remember(event, thread.id, subjectReturn, locale);
            }}
          >
            <CircleCheckIcon aria-hidden="true" className="size-4 shrink-0" />
            {acceptedAnswerLabels(locale).heading}
          </a>
          {answer.excerpt ? (
            <p className="max-w-[65ch]">
              <bdi>{answer.excerpt}</bdi>
            </p>
          ) : null}
        </div>
      )}
      <PublicReplyParent context={thread.parentContext} locale={locale} thread={thread} />
    </div>
  );
}

export function CommunityReviewTarget({ thread, locale }: { thread: CommunityThread; locale: string }) {
  const options = { locale: locale as never };
  const target = thread.reviewTarget;
  return target?.state === 'available' ? (
    <p data-slot="community-review-target" className="text-sm">
      <a
        href={
          subjectHref({ id: target.subject.id, label: target.subject.label?.value ?? target.subject.id }, locale).href
        }
        lang={target.subject.label?.language}
        className="inline-flex items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <bdi>
          {m.thread_review_details_selected_subject(
            { title: target.subject.label?.value ?? target.subject.id },
            options,
          )}
        </bdi>
      </a>
    </p>
  ) : (
    <p data-slot="community-review-target" role="status" className="text-sm text-muted-foreground">
      {m.subject_community_review_target_unavailable({}, options)}
    </p>
  );
}
