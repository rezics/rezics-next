import { SESSION_HEADER, type KernelClient } from '@rezics/client';
import type { FakeRoute } from '../fake-modules.ts';

type Decision = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['moderation-decisions']>['get']>>['data']>;
type DecisionState = 'open' | 'pending' | 'expired';

export const pendingDecisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const pendingAppealId = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const createdAppeal = {
  status: 201,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000013',
  headers: { [SESSION_HEADER]: 'illustrative-appeal-receipt', 'cache-control': 'private, no-store' },
};

/** Illustrative composed receipts use the installed closed advice/context contract. */
function decision(id: string, state: DecisionState) {
  const body = {
    id,
    targetKind: 'post',
    targetId: 'decision-post',
    action: 'takedown',
    statement: 'This post was withheld because it included personal information without consent.',
    decidedAt: '2026-10-01T09:30:00.000Z',
    appealDeadline: state === 'expired' ? '2026-10-28T09:30:00.000Z' : '2027-04-02T09:30:00.000Z',
    appeal: state === 'pending' ? { id: pendingAppealId, outcome: null, statement: null, resolvedAt: null } : null,
    viewer: {
      affectedAuthor: true,
      observedAt: '2026-11-04T00:00:00.000Z',
      appeal:
        state === 'open'
          ? { state: 'permitted' }
          : { state: 'unavailable', reason: state === 'pending' ? 'already_appealed' : 'deadline_passed' },
    },
    targetContext: { state: 'concealed' },
  } satisfies Decision;
  return {
    status: 200,
    ...body,
    headers: { [SESSION_HEADER]: `illustrative-decision-source-${id}-${state}` },
  };
}

const states: Record<string, DecisionState> = {
  'decision-open': 'open',
  [pendingDecisionId]: 'pending',
  'decision-expired': 'expired',
};

const readDecision: FakeRoute = {
  method: 'GET',
  path: /^\/v1\/moderation-decisions\/([^/]+)$/,
  story: ({ match }) => {
    const id = decodeURIComponent(match?.[1] ?? '');
    const state = states[id];
    return state ? decision(id, state) : { status: 404, code: 'not_found' };
  },
  fixture: ({ match }) => {
    const id = decodeURIComponent(match?.[1] ?? '');
    const state = states[id];
    return state ? decision(id, state) : { status: 404, code: 'not_found' };
  },
};

function appealReceipt({ match }: { match: RegExpExecArray | null }) {
  const state = states[decodeURIComponent(match?.[1] ?? '')];
  if (state === 'open') return createdAppeal;
  if (state === 'pending') return { status: 409, code: 'conflict' };
  if (state === 'expired') return { status: 422, code: 'unsupported_query' };
  return { status: 404, code: 'not_found' };
}

const appeal: FakeRoute = {
  method: 'POST',
  path: /^\/v1\/moderation-decisions\/([^/]+):appeal$/,
  story: appealReceipt,
  fixture: appealReceipt,
};

const pendingReceipt = () => ({
  status: 200,
  headers: { [SESSION_HEADER]: 'illustrative-pending-receipt', 'cache-control': 'private, no-store' },
  __responseBody: { id: pendingAppealId, decisionId: pendingDecisionId, status: 'pending' },
});
const readPendingAppeal: FakeRoute = {
  method: 'GET',
  path: `/v1/moderation-appeals/${pendingAppealId}`,
  story: pendingReceipt,
  fixture: pendingReceipt,
};

export const routes = [readDecision, appeal, readPendingAppeal];
