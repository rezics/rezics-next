import { candidateContext } from '../../features/catalogue/candidate-context.ts';
import type { WithdrawnProposal } from '../../features/catalogue/proposal-recovery';
import type { FakeRoute } from '../fake-modules';

export const proposalRecoveryAccount = '00000000-0000-4000-8000-000000008101';
export const withdrawnProposal = {
  subject: '00000000-0000-4000-8000-000000008102',
  subjectLabel: 'The Glass Orchard',
  candidate: '00000000-0000-4000-8000-000000008103',
  property: 'schema:description',
  deletedAt: '2026-11-29T10:00:00Z',
  purgeAfter: '2026-12-29T10:00:00Z',
} satisfies WithdrawnProposal;
const directory = `/v1/accounts/${proposalRecoveryAccount}/catalogue/withdrawn-proposals`;
const candidate = `/v1/subjects/${withdrawnProposal.subject}/candidates/${withdrawnProposal.candidate}`;
const proposalSession = 'story-proposal-recovery-session';
const sessionHeaders = { 'rezics-session-token': proposalSession };
const invalid = { status: 400, code: 'invalid_request' };
const denied = { status: 403, code: 'forbidden' };

type Recovery = {
  scenario: 'ready' | 'lost-response' | 'denied';
  restoreKey: string | null;
  restoreAttempts: (string | null)[];
  listSessions: (string | null)[];
};
let active: { fixture: Recovery } | undefined;

/** Isolate the synthetic proposal and receipts to the selected page story. */
export function proposalRecoveryFixture(scenario: Recovery['scenario'] = 'ready') {
  const fixture: Recovery = { scenario, restoreKey: null, restoreAttempts: [], listSessions: [] };
  function install() {
    fixture.restoreKey = null;
    fixture.restoreAttempts.length = 0;
    fixture.listSessions.length = 0;
    const mounted = { fixture };
    active = mounted;
    return () => {
      if (active === mounted) active = undefined;
    };
  }
  return { install, restoreAttempts: fixture.restoreAttempts, listSessions: fixture.listSessions };
}

function ownRequest(request: Request): boolean {
  return request.headers.get('authorization') === 'Bearer recorded-story-token';
}

function proposalRequest(request: Request): boolean {
  return ownRequest(request) && request.headers.get('rezics-session-token') === proposalSession;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      const mounted = active;
      if (!mounted?.fixture.restoreKey || !ownRequest(request)) return;
      const input: unknown = await request.json();
      const subject = { type: 'semantic.subject', id: withdrawnProposal.subject };
      const context = { type: 'semantic.context', id: candidateContext };
      if (
        active !== mounted ||
        !input ||
        typeof input !== 'object' ||
        !('resources' in input) ||
        !Array.isArray(input.resources) ||
        input.resources.length !== 2 ||
        input.resources[0]?.type !== subject.type ||
        input.resources[0]?.id !== subject.id ||
        input.resources[1]?.type !== context.type ||
        input.resources[1]?.id !== context.id
      )
        return;
      return {
        status: 200,
        resources: [
          { ...subject, viewerActions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }] },
          { ...context, viewerActions: [] },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: directory,
    story: ({ request }) => {
      const fixture = active?.fixture;
      if (!fixture || !ownRequest(request)) return denied;
      const session = request.headers.get('rezics-session-token');
      const query = new URL(request.url).searchParams;
      if (query.size !== 1 || query.get('limit') !== '20' || (session !== null && session !== proposalSession))
        return invalid;
      fixture.listSessions.push(session);
      if (fixture.scenario === 'denied') return denied;
      return {
        status: 200,
        headers: sessionHeaders,
        proposals: fixture.restoreKey === null ? [withdrawnProposal] : [],
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: `${candidate}/lifecycle`,
    story: ({ request }) => {
      const fixture = active?.fixture;
      if (!fixture || fixture.scenario === 'denied' || !proposalRequest(request)) return denied;
      if (new URL(request.url).searchParams.get('property') !== withdrawnProposal.property) return invalid;
      const restored = fixture.restoreKey !== null;
      return {
        status: 200,
        headers: sessionHeaders,
        subject: withdrawnProposal.subject,
        candidate: withdrawnProposal.candidate,
        property: withdrawnProposal.property,
        state: restored ? 'available' : 'deleted',
        viewer: 'account',
        selected: false,
        actions: { state: 'available', operations: [restored ? 'delete' : 'restore'] },
      };
    },
  },
  {
    method: 'POST',
    path: `${candidate}:restoreDeleted`,
    story: async ({ request }) => {
      const mounted = active;
      if (!mounted) return denied;
      const { fixture } = mounted;
      const key = request.headers.get('idempotency-key');
      fixture.restoreAttempts.push(key);
      if (fixture.scenario === 'denied' || !proposalRequest(request)) return denied;
      const body: unknown = await request.json();
      if (active !== mounted) return denied;
      if (!key || !body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 0)
        return invalid;
      if (fixture.restoreKey !== null && fixture.restoreKey !== key) return { status: 409, code: 'conflict' };
      fixture.restoreKey = key;
      if (fixture.scenario === 'lost-response' && fixture.restoreAttempts.length === 1)
        return { status: 503, code: 'dependency_unavailable' };
      return {
        status: 200,
        headers: sessionHeaders,
        subject: withdrawnProposal.subject,
        candidate: withdrawnProposal.candidate,
        deleted: false,
      };
    },
  },
];
