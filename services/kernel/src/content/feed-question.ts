import type { Actor } from '../request/access.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import { routeOf } from '../route/route.ts';
import {
  REVIEW_CONTEXT_MAX_WITNESSES,
  qualifyReviewContextWitnesses,
  resolveRatingQuestionSelection,
  assertCurrentRatingQuestionSelection,
  type ReviewContextCandidate,
} from './review-context-eligibility.ts';
import subjectReviewCandidates from './feed-question-candidates.sql';
import { withFeedReadConnection } from './feed-read-connection.ts';
import type { ContentReadDependencies } from './reads.ts';
import {
  FEED_CANDIDATE_LIMIT,
  type FeedItem,
  type FeedLaneCandidate,
  type FeedPosition,
  type FeedQuestionAdmission,
  type FeedQuestionSession,
} from './contract/index.ts';

type FeedQuestionDependencies = ContentReadDependencies;

function subjectId(item: FeedItem | null): string | undefined {
  return item?.destination.kind === 'subject' ? item.destination.id : undefined;
}

/** Resolve the question before lane reads and retain its native selection through final admission. */
export async function createFeedQuestionSession(
  dependencies: FeedQuestionDependencies,
  actor: Actor,
  ratingQuestionId: string,
  deadline: number,
): Promise<FeedQuestionSession> {
  const context = { actor, deadline };
  const selection = await resolveRatingQuestionSelection(dependencies, ratingQuestionId, context);
  const question = selection.question;
  let placement: string | undefined;

  async function qualify(
    candidates: readonly FeedLaneCandidate[],
    after: FeedPosition['ratingQuestionAfter'] = {},
  ): Promise<readonly FeedQuestionAdmission[]> {
    if (candidates.length > FEED_CANDIDATE_LIMIT) throw new RangeError('At most 160 mixed feed candidates');
    const admissions: FeedQuestionAdmission[] = candidates.map(() => 'absent');
    const subjectPositions = new Map<string, number[]>();
    const directWitnessPositions: number[] = [];
    const directWitnesses: ReviewContextCandidate[] = [];

    for (const [index, candidate] of candidates.entries()) {
      const id = subjectId(candidate.item);
      if (id !== undefined) subjectPositions.set(id, [...(subjectPositions.get(id) ?? []), index]);
    }
    const subjectIds = [...subjectPositions.keys()];
    const suppliedBudget = candidates.reduce((total, candidate) => total + (candidate.questionWitness ? 1 : 0), 0);
    const subjectBudget = REVIEW_CONTEXT_MAX_WITNESSES - suppliedBudget;
    const perSubjectLimit = subjectIds.length ? Math.floor(subjectBudget / subjectIds.length) : 0;
    if (subjectIds.length && perSubjectLimit < 1)
      throw new RangeError('Question witness budget must admit one candidate per Subject');
    const keys = jsonParameter(
      subjectIds.map((id) => ({
        subject_id: id,
        after_route: after[id] ? routeOf(after[id]) : -1,
        after_id: after[id] ?? id,
      })),
    );
    const locate = async () => {
      if (!subjectIds.length) return;
      return withFeedReadConnection(dependencies.pool, deadline, async (client) => {
        // Reviews live on their authors' routes. Even an empty seek needs
        // complete placement in the same snapshot as the locator.
        const generation = await readNativePartitionCoverage(client);
        if (!generation || (placement && generation !== placement)) return;
        placement = generation;
        const rows = await nativeSourceQuery(client, subjectReviewCandidates, {
          keys,
          question_id: question.id,
          take: perSubjectLimit + 1,
        });
        return Map.groupBy(rows, (row) => row.subject_id);
      });
    };
    const located = await locate();
    const witnesses: ReviewContextCandidate[] = [];
    const subjectWitnessPositions = new Map<string, number[]>();

    for (const id of subjectIds) {
      const positions: number[] = [];
      for (const row of (located?.get(id) ?? []).slice(0, perSubjectLimit)) {
        positions.push(witnesses.length);
        witnesses.push({ kind: 'subject', subjectId: id, threadId: row.thread_id });
      }
      subjectWitnessPositions.set(id, positions);
    }

    for (const [index, candidate] of candidates.entries()) {
      const item = candidate.item;
      if (!item) continue;
      const id = subjectId(item);
      if (id !== undefined) continue;

      if (candidate.questionWitnessState === 'refused') {
        admissions[index] = 'refused';
        continue;
      }
      const supplied = candidate.questionWitness;
      if (!supplied) {
        if (
          candidate.questionWitnessState !== 'absent' &&
          item.key.owner === 'content' &&
          (item.key.kind === 'review' || item.key.kind === 'post')
        )
          admissions[index] = 'refused';
        continue;
      }
      const matchesPrimary =
        (item.key.owner === 'content' &&
          supplied.kind === 'thread' &&
          (item.key.kind === 'review' || item.key.kind === 'thread') &&
          item.destination.kind === 'thread' &&
          item.destination.id === supplied.threadId &&
          supplied.postId === undefined) ||
        (item.key.owner === 'content' &&
          supplied.kind === 'post' &&
          item.key.kind === 'post' &&
          item.destination.kind === 'post' &&
          item.destination.id === supplied.postId &&
          item.destination.threadId === supplied.threadId);
      if (!matchesPrimary) {
        admissions[index] = 'refused';
        continue;
      }
      directWitnessPositions.push(index);
      directWitnesses.push(
        supplied.kind === 'thread'
          ? {
              kind: 'thread',
              subjectId: supplied.subjectId,
              threadId: supplied.threadId,
              ...(supplied.voteRevision === undefined ||
              (supplied.voteQuestionId !== undefined && supplied.voteQuestionId !== question.id)
                ? {}
                : { voteRevision: supplied.voteRevision }),
            }
          : {
              kind: 'post',
              subjectId: supplied.subjectId,
              threadId: supplied.threadId,
              postId: supplied.postId,
              ...(supplied.voteRevision === undefined ||
              (supplied.voteQuestionId !== undefined && supplied.voteQuestionId !== question.id)
                ? {}
                : { voteRevision: supplied.voteRevision }),
            },
      );
    }

    const directOffset = witnesses.length;
    witnesses.push(...directWitnesses);
    let qualified: readonly ('current' | 'absent' | 'refused')[];
    if (witnesses.length) {
      qualified = await qualifyReviewContextWitnesses(dependencies, selection, witnesses, context);
    } else {
      await assertCurrentRatingQuestionSelection(dependencies, selection, context);
      qualified = [];
    }

    const currentLocated = located && (await locate());
    for (const [id, positions] of subjectWitnessPositions) {
      if (!located || !currentLocated) {
        for (const position of subjectPositions.get(id)!) admissions[position] = 'refused';
        continue;
      }
      const rows = located.get(id) ?? [];
      const current = currentLocated.get(id) ?? [];
      const revisions = new Map(current.map((row) => [row.thread_id, row.revision_id]));
      let result: FeedQuestionAdmission = 'refused';
      if (
        positions.some(
          (position, index) =>
            qualified[position] === 'current' && revisions.get(rows[index]!.thread_id) === rows[index]!.revision_id,
        )
      ) {
        result = 'current';
      } else if (JSON.stringify(rows) === JSON.stringify(current)) {
        // A skipped prefix may contain withheld reviews. Only an empty exact
        // range from its beginning can prove there is no matching opening.
        if (!rows.length && !after[id]) result = 'absent';
        else if (rows.length > perSubjectLimit) result = { after: rows[perSubjectLimit - 1]!.thread_id };
      }
      for (const position of subjectPositions.get(id)!) admissions[position] = result;
    }
    for (const [index, position] of directWitnessPositions.entries())
      admissions[position] = qualified[directOffset + index]!;

    return admissions;
  }

  return {
    id: question.id,
    revision: question.revision,
    qualify,
    finish() {
      return assertCurrentRatingQuestionSelection(dependencies, selection, context);
    },
  };
}
