import {
  markManagementOperationReturned,
  readPendingManagementOperationStepUp,
  storePendingManagementOperationStepUp,
} from '../../../management-operation-step-up';
import { managementOperationProfile } from '../../../management-operations';
import { preparePrivateAuthStoryRequest } from '../../support/private-auth-request';

export const openingIdentity = {
  human: '11111111-1111-7111-8111-111111111111',
  operator: '22222222-2222-7222-8222-222222222222',
  subject: '33333333-3333-7333-8333-333333333333',
  reservation: '44444444-4444-7444-8444-444444444444',
};

// The Web account-management example for Atlas Indexer and its human operator.
export const managedSelection = {
  subject: '01a1a000-0000-7000-8000-000000000103',
  operator: '01a1a000-0000-7000-8000-000000000101',
};

export type OpeningObservation = {
  sessionReads: number;
  reviewedSelection: boolean[];
  approvedSelection: boolean[];
  issuanceRequests: number;
};

const reviewPath = '/account-management/operators/opening-page';
const approvePath = '/account-operations/approve';
const issuePath = '/operator-sessions/open';

async function readBody(input: RequestInfo | URL, url: URL, init?: RequestInit) {
  const request = new Request(input instanceof Request ? input : url, init);
  return (await request.json()) as {
    accountId?: string;
    operationKey?: string;
    operatorAccountId?: string;
    subjectAccountId?: string;
    operation?: { kind?: string; operatorAccountId?: string; subjectAccountId?: string };
  } | null;
}

export type OpeningMode = 'returned' | 'ordinary' | 'open' | 'retry' | 'refused' | 'lost';

export function installOpeningFixture(observation: OpeningObservation, mode: OpeningMode) {
  const origin = window.location.origin;
  const releaseRequest = preparePrivateAuthStoryRequest('/automated/open');
  const stepUpKey = 'rezics.management-operation.step-up';
  const previousStepUp = window.sessionStorage.getItem(stepUpKey);
  window.sessionStorage.removeItem(stepUpKey);

  const personal = mode === 'ordinary' || mode === 'returned';
  const identity = personal
    ? { ...managedSelection, human: managedSelection.operator, reservation: '01a1a000-0000-7000-8000-000000000104' }
    : openingIdentity;
  if (mode === 'returned') {
    storePendingManagementOperationStepUp({
      accountId: identity.human,
      operationKey: crypto.randomUUID(),
      operation: { kind: 'opening', subjectAccountId: identity.subject, operatorAccountId: identity.operator },
    });
    const pending = readPendingManagementOperationStepUp();
    if (!pending || !markManagementOperationReturned(pending))
      throw new Error('Cannot prepare the returned selection.');
  }
  const privateReview = {
    stage: 'current',
    viewer: { accountId: identity.human },
    subject: { id: identity.subject, kind: 'actor' },
    operator: { id: identity.operator, kind: personal ? 'actor' : 'organization' },
    relation: { reservationId: identity.reservation, version: '7' },
    disclosure: 'unavailable',
    allowedActions: ['opening'],
  };

  const profile = managementOperationProfile('opening');
  const session = {
    account_id: identity.human,
    client_id: mode === 'ordinary' ? 'login' : profile.client_id,
    scope: mode === 'ordinary' ? [] : [...profile.scope],
    auth_time: Math.floor(Date.now() / 1000),
    authn_epoch: 0,
    amr: ['pwd'],
  };
  const opened = { ...session, account_id: identity.subject, amr: ['operator'] };
  const previousFetch = globalThis.fetch;
  const handle = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (!['/session', reviewPath, approvePath, issuePath].includes(url.pathname)) return previousFetch(input, init);
    if (url.origin !== origin) return new Response(null, { status: 403 });
    if (url.pathname === '/session' && method === 'GET') {
      observation.sessionReads++;
      // A later session read can differ from the requested opening profile.
      if (observation.issuanceRequests && mode === 'lost')
        return Response.json({ ...opened, scope: ['subject:read', 'account:manage:extension', 'archive:review'] });
      return Response.json(observation.issuanceRequests ? opened : session);
    }
    if (url.pathname === reviewPath && method === 'POST') {
      const body = await readBody(input, url, init);
      const matches = body?.operatorAccountId === identity.operator && body.subjectAccountId === identity.subject;
      observation.reviewedSelection.push(matches);
      if (!matches) return Response.json({ stage: 'refused' }, { status: 403 });
      if (mode === 'retry' && observation.reviewedSelection.length === 1)
        return Response.json({ stage: 'unavailable' }, { status: 503 });
      return Response.json(privateReview);
    }
    if (url.pathname === approvePath && method === 'POST') {
      const body = await readBody(input, url, init);
      observation.approvedSelection.push(
        body?.accountId === identity.human &&
          Boolean(body.operationKey) &&
          body.operation?.kind === 'opening' &&
          body.operation.operatorAccountId === identity.operator &&
          body.operation.subjectAccountId === identity.subject,
      );
      if (mode !== 'refused' && observation.approvedSelection.at(-1))
        return Response.json({
          reference: 'story.' + 'a'.repeat(43),
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        });
      return Response.json({ error: 'account_operation_denied', effect_status: 'not_applied' }, { status: 403 });
    }
    if (url.pathname === issuePath && method === 'POST') {
      observation.issuanceRequests++;
      if (mode === 'lost') throw new TypeError('Opening response lost');
      return Response.json(opened);
    }
    return new Response(null, { status: 403 });
  };
  const receive = Object.assign(handle, { preconnect: previousFetch.preconnect });
  globalThis.fetch = receive;

  return () => {
    if (globalThis.fetch === receive) globalThis.fetch = previousFetch;
    if (previousStepUp === null) window.sessionStorage.removeItem(stepUpKey);
    else window.sessionStorage.setItem(stepUpKey, previousStepUp);
    releaseRequest();
  };
}
