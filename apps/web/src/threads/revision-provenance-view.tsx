import { RecordedVote } from './recorded-vote';
import { ResourceIdentifier } from '../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import { citationLabel, citationScore } from './review-rating-display';
import type { VoteCitation } from './post-writes';
import { differingReviewVote } from './revision-provenance';
import { STANDARD_QUESTION_ID } from './review-vote';
import { subjectTitle, type ThreadSubject } from './subjects';
import type { ThreadPublishedCitation, ThreadReviewContext } from './thread-page-context';

/** Native revision metadata is a reading region; shadcn has no equivalent provenance component. */
export function RevisionProvenance({
  revision,
  subjects,
  currentVote,
  currentVotes,
  review = false,
  showLicence = true,
  publishedCitation,
  publishedCitations,
  reviewTarget,
}: {
  revision: {
    revisionId?: string;
    licence: string;
    subjectIds: readonly string[];
    voteCitation?: VoteCitation | null;
    voteCitations?: readonly VoteCitation[];
  };
  subjects: readonly ThreadSubject[];
  /** Only supplied from an author-private read while the author is still signed in. */
  currentVote?: VoteCitation | null;
  currentVotes?: Record<string, VoteCitation> | undefined;
  review?: boolean;
  /** False when the reader already displays this revision's licence beside its disclosure control. */
  showLicence?: boolean;
  /** The mounted page supplies recorded units separately from unavailable historical question metadata. */
  publishedCitation?: ThreadPublishedCitation | undefined;
  publishedCitations?: readonly ThreadPublishedCitation[] | undefined;
  reviewTarget?: ThreadReviewContext['target'] | undefined;
}) {
  const locale = getLocale();
  const published = publishedCitations ?? (publishedCitation ? [publishedCitation] : undefined);
  const citations = published
    ? published.flatMap((item) =>
        item.state === 'available'
          ? [{ questionId: item.questionId, units: item.units, revision: item.voteRevision }]
          : [],
      )
    : (revision.voteCitations ?? (revision.voteCitation ? [revision.voteCitation] : []));
  const citation = citations[0];
  const labels = new Map(
    published?.flatMap((row) =>
      row.state === 'available' && row.currentQuestion?.id === row.questionId
        ? [[row.questionId, row.currentQuestion] as const]
        : [],
    ),
  );
  const citationWithheld = published?.some(({ state }) => state === 'withheld');
  const comparisons = citations.flatMap((item) => {
    const current = revision.revisionId ? currentVotes?.[`${revision.revisionId}/${item.questionId}`] : undefined;
    const changed = differingReviewVote(item, current ?? currentVote);
    return changed ? [changed] : [];
  });
  const formatNumber = (value: number) => new Intl.NumberFormat(locale).format(value);
  const ratingLabel = (questionId: string) => {
    if (!labels.has(questionId) && citations.length === 1) return null;
    const index = citations.findIndex((item) => item.questionId === questionId);
    const fallback =
      questionId === STANDARD_QUESTION_ID
        ? m.review_rating_global()
        : `${m.post_history_question()} ${formatNumber(index + 1)}`;
    return `${citationLabel(labels.get(questionId), fallback)} · `;
  };
  const questionIds = citations.map((item) => item.questionId);
  const formatVoteCitation = (vote: VoteCitation) => (
    <RecordedVote
      units={formatNumber(vote.units)}
      questionId={vote.questionId}
      revision={formatNumber(vote.revision)}
      peers={questionIds}
      locale={locale}
    />
  );
  const subjectsById = new Map(subjects.map((subject) => [subject.id, subject] as const));
  // Use positions in this revision, even when only some titles are available.
  const subjectRows = revision.subjectIds.map((id, index) => {
    const subject = subjectsById.get(id);
    const title = subject && subjectTitle(subject, locale);
    if (title?.trim()) return { id, named: true, label: title };
    const unavailable = m.discussion_provenance_details_subject_unavailable();
    const label = revision.subjectIds.length === 1 ? unavailable : `${formatNumber(index + 1)} · ${unavailable}`;
    return { id, named: false, label };
  });
  const unresolved = subjectRows.filter((row) => !row.named);
  const unresolvedSubjectIds = unresolved.map(({ id }) => id);
  const hasExactSourceDetails = unresolvedSubjectIds.length > 0 || !!citation;
  if (!showLicence && !reviewTarget && !revision.subjectIds.length && !citation && !citationWithheld && !review)
    return null;
  return (
    <aside aria-label={m.thread_provenance_heading()} className="min-w-0 space-y-3 text-sm text-muted-foreground">
      {showLicence ? (
        <p className="break-words">
          <span className="font-medium">{m.thread_history_licence()}:</span> {revision.licence}
        </p>
      ) : null}
      {reviewTarget ? (
        <div data-slot="thread-review-target" className="space-y-1">
          <p className="font-medium">{m.subject_community_original_target()}</p>
          {reviewTarget.state === 'available' && reviewTarget.subject.label ? (
            <a
              href={subjectHref({ id: reviewTarget.subject.id, label: reviewTarget.subject.label.value }, locale).href}
              lang={reviewTarget.subject.label.language || undefined}
              className="inline-flex max-w-full items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [overflow-wrap:anywhere]"
            >
              {reviewTarget.subject.label.value}
            </a>
          ) : (
            <p>{m.subject_community_review_target_unavailable()}</p>
          )}
        </div>
      ) : null}
      {revision.subjectIds.length ? (
        <div className="space-y-1">
          <p className="font-medium">{m.thread_provenance_subjects()}</p>
          <ul className="space-y-1">
            {subjectRows.map(({ id, named, label }) => (
              <li key={id} className="break-words [overflow-wrap:anywhere]">
                {named ? (
                  <a href={subjectHref({ id, label }, locale).href} className="underline underline-offset-4">
                    {label}
                  </a>
                ) : (
                  label
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {citation ? (
        <dl className="space-y-2 [overflow-wrap:anywhere]">
          <div>
            <dt className="font-medium">{m.thread_provenance_rating()}</dt>
            {citations.map((item) => (
              <dd key={item.questionId}>
                {ratingLabel(item.questionId)}
                {/* A current custom scale cannot establish the scale when the review was written. */}
                {citationScore(item, undefined, locale) ??
                  m.discussion_provenance_details_rating_units({ units: formatNumber(item.units) })}
              </dd>
            ))}
          </div>
          {comparisons.length ? (
            <div>
              <dt className="font-medium">{m.thread_provenance_current_vote()}</dt>
              {comparisons.map((vote) => (
                <dd key={vote.questionId}>
                  {ratingLabel(vote.questionId)}
                  {citationScore(vote, labels.get(vote.questionId), locale) ??
                    m.discussion_provenance_details_rating_units({ units: formatNumber(vote.units) })}
                </dd>
              ))}
            </div>
          ) : null}
        </dl>
      ) : citationWithheld ? (
        <p>{m.subject_community_citation_unavailable()}</p>
      ) : review ? (
        <p>{m.thread_provenance_unscored()}</p>
      ) : null}
      {published?.some((row) => row.state === 'available') ? (
        <p data-slot="thread-historical-question-unavailable">{m.search_review_historical_question_unavailable()}</p>
      ) : null}
      {hasExactSourceDetails ? (
        <details className="min-w-0 [overflow-wrap:anywhere]">
          <NativeDisclosureSummary className="inline-flex cursor-pointer items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            {m.discussion_provenance_details_heading()}
          </NativeDisclosureSummary>
          <dl className="mt-2 space-y-2 [overflow-wrap:anywhere]">
            {unresolved.map(({ id, label }) => (
              <div key={id}>
                <dt className="font-medium">{label}</dt>
                <dd>
                  <ResourceIdentifier label={label} value={id} peers={unresolvedSubjectIds} />
                </dd>
              </div>
            ))}
            {citation ? (
              <div>
                <dt className="font-medium">{m.thread_provenance_rating()}</dt>
                {citations.map((item) => {
                  const question = labels.get(item.questionId);
                  return (
                    <dd key={item.questionId}>
                      <p>{formatVoteCitation(item)}</p>
                      {question ? (
                        <p>
                          <bdi>{question.label}</bdi> ·{' '}
                          {m.thread_review_current_scale({ revision: formatNumber(question.revision) })}
                          {' · '}
                          {m.post_history_scale_value({
                            min: formatNumber(question.scale.min),
                            max: formatNumber(question.scale.max),
                            step: formatNumber(question.scale.displayStep),
                          })}
                        </p>
                      ) : null}
                    </dd>
                  );
                })}
              </div>
            ) : null}
            {comparisons.length ? (
              <div>
                <dt className="font-medium">{m.discussion_provenance_details_current_vote()}</dt>
                {comparisons.map((vote) => (
                  <dd key={vote.questionId}>{formatVoteCitation(vote)}</dd>
                ))}
              </div>
            ) : null}
          </dl>
        </details>
      ) : null}
    </aside>
  );
}
