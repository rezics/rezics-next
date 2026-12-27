import type { VndbPage, VndbReviewInput, VndbRow } from '../../library/personal-list-import/contract';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';

export const reviewUpload = '00000000-0000-4000-8000-000000000274';
const path = `/v1/libraryImports/vndb/${reviewUpload}`;
const missing = { status: 404, code: 'not_found' };
const conflict = { status: 409, code: 'conflict' };

type ReviewVisit = { owner: string; page: VndbPage; requests: string[] };
let retained: ReviewVisit | undefined;

export function prepareVndbReview(owner: string, page: VndbPage) {
  const visit = { owner, page: structuredClone(page), requests: [] };
  retained = visit;
  return () => {
    if (retained === visit) retained = undefined;
  };
}

export function vndbReviewRequests() {
  return retained?.requests;
}

// A stored decision and a fresh preview can serialize the same facts in different key orders.
function readRow(row: VndbRow): VndbRow {
  const score = row.scoreDecision;
  if (!score || !('action' in score)) return row;
  const { min, max, step } = score.question.scale;
  const vote = score.currentVote;
  return {
    ...row,
    scoreDecision: {
      ...score,
      question: { ...score.question, scale: { max, min, step } },
      currentVote:
        vote.state === 'set' ? { at: vote.at, state: vote.state, units: vote.units, revision: vote.revision } : vote,
    },
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path,
    story: ({ request }) => {
      if (!retained) return;
      if (storyAccountId() !== retained.owner) return missing;
      const offset = Number(new URL(request.url).searchParams.get('offset'));
      retained.requests.push(`read:${offset}`);
      return { status: 200, ...retained.page, rows: retained.page.rows.slice(offset, offset + 8).map(readRow) };
    },
  },
  {
    method: 'POST',
    path: `${path}:review`,
    story: async ({ request }) => {
      const visit = retained;
      if (!visit) return;
      if (storyAccountId() !== visit.owner) return missing;
      const body = (await request.json()) as VndbReviewInput;
      const row = visit.page.rows[body.ordinal];
      if (!row?.target || body.targetId !== row.target.targetId) return conflict;
      const { targetId, states, baseline } = row.target;
      const reviewId = crypto.randomUUID();
      visit.requests.push(`${body.action}:${row.ordinal}`);
      if (body.action === 'state' && body.state && states.some((item) => item.id === body.state)) {
        row.decision = {
          reviewId,
          status: 'reviewed',
          targetId,
          action: 'state',
          state: body.state,
          baseline,
          replace: !!body.replace,
          progress: null,
        };
        return { status: 200, __responseBody: row.decision };
      }
      const { question, currentVote, sourceReason } = row.nativeScore;
      if (
        body.action !== 'score' ||
        !question ||
        body.questionId !== question.id ||
        body.questionRevision !== question.revision ||
        currentVote.state === 'unavailable' ||
        body.selection.kind !== 'vote' ||
        body.consent !== 'adopt-native-vote'
      )
        return conflict;
      const { units } = body.selection;
      if (!Number.isInteger(units) || units < question.scale.min || units > question.scale.max) return conflict;
      row.scoreDecision = {
        reviewId,
        status: 'reviewed',
        targetId,
        action: 'vote',
        units,
        question,
        currentVote,
        consent: body.consent,
        sourceReason,
        nativeAdmission: 'conditional',
      };
      return { status: 200, __responseBody: row.scoreDecision };
    },
  },
  {
    method: 'POST',
    path: `${path}:apply`,
    story: () => {
      if (!retained) return;
      if (storyAccountId() !== retained.owner) return missing;
      retained.requests.push('apply');
      return conflict;
    },
  },
];
