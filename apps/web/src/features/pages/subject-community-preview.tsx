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
}: {
  kind: CommunityKind;
  thread: CommunityThread;
  locale: string;
}) {
  const options = { locale: locale as never };
  const target = thread.reviewTarget;
  const citation = thread.voteCitation;
  const recorded = thread.card?.citation;
  return (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]" data-slot="subject-community-preview">
      {kind === 'discussion' && (
        <p className="text-sm text-muted-foreground" data-slot="community-licence">
          {m.thread_history_licence({}, options)}: <bdi>{thread.licence}</bdi>
        </p>
      )}
      {kind === 'review' ? (
        <>
          {target?.state === 'available' ? (
            <p data-slot="community-review-target" className="text-sm">
              <a
                href={
                  subjectHref(
                    { id: target.subject.id, label: target.subject.label?.value ?? target.subject.id },
                    locale,
                  ).href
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
          )}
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
                  {m.thread_provenance_vote(
                    {
                      units: new Intl.NumberFormat(locale).format(citation.units),
                      questionId: citation.questionId,
                      revision: new Intl.NumberFormat(locale).format(citation.revision),
                    },
                    options,
                  )}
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
      <PublicReplyParent context={thread.parentContext} locale={locale} thread={thread} />
    </div>
  );
}
