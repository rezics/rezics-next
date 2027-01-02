import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useCallback } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { voteDisplayNumber, type RatingQuestion } from '../ratings/question-contract';
import { meaningExcerpt } from '../ratings/question-presentation';
import { useReviewPage } from './review-page';
import { STANDARD_QUESTION_ID } from './review-vote';
import { readReviewQuestions } from './review-vote-read';

export type ReviewCriterion = Pick<RatingQuestion, 'id' | 'label' | 'meaning' | 'scale'> &
  Partial<Pick<RatingQuestion, 'grain' | 'realmId'>> & { realmLabel?: string };

/** Existing saved answers stay independently readable when the Subject type was withheld. */
export function reviewQuestionGrain(subjectType: string | undefined) {
  const grain = ratingTargetGrain(subjectType);
  if (grain === 'work' || grain === 'release') return grain;
  return undefined;
}

/** The caller keys the mounted page by audience, source, target and committed prefix. */
export function useReviewQuestions({
  enabled,
  excludeStandard,
  locale,
  expectedReader,
  realmId,
  grain,
  prefix,
}: {
  enabled: boolean;
  excludeStandard?: boolean;
  locale: Locale;
  expectedReader: string | null;
  realmId: string;
  grain: 'work' | 'release';
  prefix: string;
}) {
  return useReviewPage(
    enabled,
    useCallback(
      async (cursor, signal) => {
        const page = await readReviewQuestions({
          data: { locale, expectedReader, ...(realmId ? { realmId } : {}), grain, cursor, prefix },
          signal,
        });
        return excludeStandard ? { ...page, rows: page.rows.filter((q) => q.id !== STANDARD_QUESTION_ID) } : page;
      },
      [locale, expectedReader, realmId, grain, prefix, excludeStandard],
    ),
  );
}

/** Distinguish identical names by the question's wording and scale before showing a reference. */
export function reviewQuestionLabels(choices: ReviewCriterion[], locale: Locale, active?: string) {
  const options = { locale };
  const names = identityPeers(
    choices,
    (q) => q.id,
    (q) => [q.label],
  );
  const rows = choices.map((q) => {
    const scale = voteDisplayNumber(locale, q);
    const meaning = q.meaning && q.meaning !== q.label ? meaningExcerpt(q.meaning) : undefined;
    return {
      id: q.id,
      label: q.label,
      realmLabel: q.realmLabel,
      meaning: q.id === STANDARD_QUESTION_ID ? m.review_rating_overall({}, options) : meaning,
      scale: m.rating_native_scale({ min: scale.min, max: scale.max, step: scale.step }, options),
      current: q.grain === 'release' && q.id === active ? m.thread_review_current_question({}, options) : undefined,
    };
  });
  const peers = identityPeers(
    rows,
    (q) => q.id,
    (q) => [q.label, q.meaning, q.scale],
  );
  return rows.map((q) => ({
    ...q,
    details: names.has(q.id) || active === q.id,
    identifier: peers.has(q.id) ? shortenIdentifier(q.id, peers.get(q.id)) : undefined,
  }));
}
