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
