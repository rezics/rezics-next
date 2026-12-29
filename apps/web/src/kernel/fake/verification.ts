import type { FakeRoute } from '../fake-modules.ts';
import { demoAgentAccounts, demoAgentSubjects } from '../agent-fixtures.ts';
import { storyAccountId, storyViewerId } from './identities';
import { isRecord } from './languages.ts';

const verificationPath = /^\/v1\/accounts\/[^/]+\/verification$/;
const verificationSubject = demoAgentSubjects[0]!;

let request: Record<string, unknown> | null = null;
let sequence = 0;

export function setFakeVerificationState(
  state: 'none' | 'pending' | 'approved' | 'rejected',
  accountId = storyViewerId,
): void {
  request =
    state === 'none'
      ? null
      : {
          id: `fake-verification-${++sequence}`,
          accountId,
          accountKind: 'actor',
          requestedBy: accountId,
          relationship: 'self' as const,
          visibility: 'public' as const,
          catalogueSubjectId: verificationSubject.id,
          statement: 'This is my catalogue identity.',
          links: [],
          state,
          reason: state === 'rejected' ? 'The evidence did not establish account ownership.' : null,
          problem: null,
          decisionReceiptId: null,
          decidedBy: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
}

function verificationViewerActions(current: Record<string, unknown> | null) {
  if (!current || current.state === 'withdrawn' || current.state === 'failed' || current.state === 'rejected')
    return [{ action: 'account:update', operations: ['account.request_verification'] }];
  if (current.state === 'pending') return [{ action: 'account:update', operations: ['account.withdraw_verification'] }];
  return [];
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const value: unknown = await request
    .clone()
    .json()
    .catch(() => ({}));
  return isRecord(value) ? value : {};
}

const read: FakeRoute = {
  method: 'GET',
  path: verificationPath,
  story: ({ request: incoming }) => {
    const accountId = storyAccountId();
    if (new URL(incoming.url).pathname !== '/v1/accounts/' + encodeURIComponent(accountId) + '/verification') return;
    const current = request?.accountId === accountId ? request : null;
    return { status: 200, verificationRequest: current, viewerActions: verificationViewerActions(current) };
  },
  fixture: () => ({
    status: 200,
    verificationRequest: request,
    viewerActions: verificationViewerActions(request),
  }),
};

const subjects = demoAgentSubjects.map((subject): FakeRoute => {
  const account = demoAgentAccounts.find((candidate) => candidate.subject === subject.id);
  return {
    method: 'GET',
    path: `/v1/subjects/${subject.id}`,
    story: () =>
      request?.catalogueSubjectId === subject.id && request.accountId === storyAccountId()
        ? { status: 200, subject, account: account ? { id: account.id } : null, related: {} }
        : undefined,
  };
});

async function submitAnswer(incoming: Request) {
  const input = await body(incoming);
  const accountId = decodeURIComponent(new URL(incoming.url).pathname.split('/')[3]!.split(':')[0]!);
  request = {
    id: `fake-verification-${++sequence}`,
    accountId,
    accountKind: 'actor',
    requestedBy: accountId,
    relationship: input.relationship ?? 'self',
    visibility: input.visibility ?? 'public',
    catalogueSubjectId: input.subject,
    statement: input.statement,
    links: input.links,
    state: 'pending',
    reason: null,
    problem: null,
    decisionReceiptId: null,
    decidedBy: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  return { status: 201, verificationRequest: request };
}

const submit: FakeRoute = {
  method: 'POST',
  path: /^\/v1\/accounts\/[^/]+:requestVerification$/,
  story: ({ request: incoming }) => submitAnswer(incoming),
  fixture: ({ request: incoming }) => submitAnswer(incoming),
};

function withdrawAnswer() {
  if (request) request = { ...request, state: 'withdrawn', updatedAt: new Date().toISOString() };
  return { status: 200, verificationRequest: request };
}

const withdraw: FakeRoute = {
  method: 'POST',
  path: /^\/v1\/accounts\/[^/]+:withdrawVerification$/,
  story: withdrawAnswer,
  fixture: withdrawAnswer,
};

export const routes = [read, ...subjects, submit, withdraw];

import type { AgentClaim } from '../../account-verification/claims';

let penCount = 0;
let claimRows: AgentClaim[] | undefined;
export function setFakeAgentClaims(count: number) {
  penCount = count;
  claimRows = undefined;
}
function exampleClaim(accountId: string, name: string, index: number): AgentClaim {
  const id = String(index + 1).padStart(12, '0');
  return {
    id: '0192f3a0-6c1e-7b2a-9d4e-' + id,
    subjectId: '0192f3a0-6c1e-7b2a-9d4f-' + id,
    accountId,
    label: name,
    relationship: 'pen_name',
    origin: 'created',
    visibility: 'private',
    visibilityRevision: '1',
    usable: true,
    createdAt: '2026-10-30T08:00:00.000Z',
    viewerActions: [
      { action: 'account:update', operations: ['account.set_agent_claim_visibility', 'account.release_agent_claim'] },
    ],
  };
}
export function setPublishedExample(accountId: string) {
  setFakeAgentClaims(2);
  const rows = examples(accountId);
  rows[0]!.visibility = 'public';
  rows[1]!.label = 'Private name';
}
/** The owner published the link in another tab, then hid it again. */
export function hideExampleAgain() {
  const row = claimRows?.[0];
  if (!row || row.visibility !== 'private') throw new Error('Open a private link before changing it');
  row.visibilityRevision = String(BigInt(row.visibilityRevision) + 2n);
}
function examples(accountId: string) {
  return (claimRows ??= Array.from({ length: penCount }, (_, index) =>
    exampleClaim(accountId, index === 0 || index === penCount - 1 ? 'Kaoru' : 'River Atlas ' + (index + 1), index),
  ));
}
routes.push(
  {
    method: 'GET',
    path: '/v1/verification-requests/agent-claims',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      const start = Number(query.get('cursor') ?? 0);
      const end = start + Number(query.get('limit') ?? 20);
      const accountId = query.get('accountId')!;
      const rows = examples(accountId).filter((row) => row.accountId === accountId);
      return {
        status: 200,
        claims: rows.slice(start, end).map((row) => ({
          ...row,
          viewerActions: [{ action: 'account:verify_agent', operations: ['account.revoke_agent_claim'] }],
        })),
        next: end < rows.length ? String(end) : null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/agent-claims(?:\/([^/]+))?$/,
    story: ({ request, match }) => {
      const rows = examples(match![1]!).filter((row) => row.accountId === match![1]);
      if (match![2]) {
        const claim = rows.find((row) => row.id === match![2]);
        return claim ? { status: 200, claim } : { status: 404, code: 'not_found' };
      }
      const query = new URL(request.url).searchParams;
      const start = Number(query.get('cursor') ?? 0);
      const end = start + Number(query.get('limit') ?? 20);
      return { status: 200, claims: rows.slice(start, end), next: end < rows.length ? String(end) : null };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/accounts\/([^/]+)\/pen-names$/,
    story: async ({ request, match }) => {
      const rows = examples(match![1]!);
      const claim = exampleClaim(match![1]!, String((await body(request)).name), penCount++);
      rows.unshift(claim);
      return { status: 201, claim };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/accounts\/([^/]+)\/agent-claims\/([^/]+):(setVisibility|release|revoke)$/,
    story: async ({ request, match }) => {
      const rows = examples(match![1]!);
      const row = rows.find((row) => row.id === match![2] && row.accountId === match![1]);
      if (!row) return { status: 404, code: 'not_found' };
      if (match![3] === 'setVisibility') {
        const input = await body(request);
        if (input.expectedRevision !== row.visibilityRevision || input.visibility === row.visibility)
          return { status: 409, code: 'conflict' };
        row.visibility = input.visibility === 'public' ? 'public' : 'private';
        row.visibilityRevision = String(BigInt(row.visibilityRevision) + 1n);
      } else rows.splice(rows.indexOf(row), 1);
      return { status: 200, claimId: row.id };
    },
  },
  {
    method: 'GET',
    path: '/v1/public-agent-claims',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      const claims = (claimRows ?? [])
        .filter(
          (row) =>
            row.visibility === 'public' &&
            (row.accountId === query.get('accountId') || row.subjectId === query.get('subjectId')),
        )
        .map(({ accountId, subjectId, label, relationship, origin }) => ({
          accountId,
          subjectId,
          label,
          relationship,
          origin,
        }));
      return { status: 200, claims, next: null };
    },
  },
);
