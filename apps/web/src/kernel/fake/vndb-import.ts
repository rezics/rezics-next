import type { VndbApplyResult, VndbApplyRow, VndbPage } from '../../library/personal-list-import/contract';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';

export const retainedVndbId = '00000000-0000-4000-8000-000000000249';
const path = `/v1/libraryImports/vndb/${retainedVndbId}`;
const missing = { status: 404, code: 'not_found' };
let retained: { owner: string; page: VndbPage; pause: boolean; batches: VndbApplyRow[][] } | undefined;

export function prepareRetainedVndb(owner: string, page: VndbPage, pause = false) {
  const visit = { owner, pause, page: structuredClone(page), batches: [] };
  retained = visit;
  return () => {
    if (retained === visit) retained = undefined;
  };
}

export function retainedVndbBatches() {
  return retained?.batches;
}

// The native clock can stop a batch between two ordinals. Only acknowledged effects change the retained page.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path,
    story: () => {
      if (!retained) return;
      if (storyAccountId() !== retained.owner) return missing;
      return { status: 200, ...retained.page };
    },
  },
  {
    method: 'POST',
    path: `${path}:apply`,
    story: async ({ request }) => {
      const visit = retained;
      if (!visit) return;
      if (storyAccountId() !== visit.owner) return missing;
      const { rows } = (await request.json()) as { rows: VndbApplyRow[] };
      const deadline = visit.batches.length === 0 && rows.length > 1;
      const pause = visit.pause && visit.batches.length === 1;
      visit.batches.push(rows);
      if (pause) return { status: 200, uploadId: retainedVndbId, outcomes: [], stopped: 'deadline' };
      const outcomes: VndbApplyResult['outcomes'] = [];
      for (const { ordinal, reviewId, scoreReviewId } of rows) {
        const row = visit.page.rows[ordinal];
        const score = row?.scoreDecision;
        if (reviewId && row?.decision?.reviewId === reviewId && row.target && row.decision.state) {
          if (row.decision.status !== 'applied') {
            row.target.baseline = { state: row.decision.state, revision: 1, incarnationId: crypto.randomUUID() };
            row.decision = { ...row.decision, status: 'applied' };
          }
          outcomes.push({ ordinal, reviewId, status: 'applied', progress: null });
        } else if (
          row &&
          scoreReviewId &&
          score &&
          'action' in score &&
          score.reviewId === scoreReviewId &&
          score.action === 'vote' &&
          score.units !== null
        ) {
          const currentVote = { state: 'set' as const, units: score.units, revision: 1, at: '2026-11-05T12:00:00Z' };
          row.nativeScore = { ...row.nativeScore, currentVote };
          row.scoreDecision = { ...score, status: 'applied' };
          outcomes.push({ ordinal, scoreReviewId, status: 'applied', currentVote });
        } else return { status: 409, code: 'conflict' };
        if (deadline) break;
      }
      return { status: 200, uploadId: retainedVndbId, outcomes, stopped: deadline ? 'deadline' : null };
    },
  },
];
