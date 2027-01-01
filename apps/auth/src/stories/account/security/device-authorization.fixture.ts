import {
  DEVICE_AUTHORIZATION_CLIENT_ID,
  DEVICE_AUTHORIZATION_SCOPES,
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_LIFETIMES,
  PERSONAL_AGENT_NAME,
  type PersonalAgentScope,
  isPersonalAgentLifetime,
} from '@rezics/auth-contract';
import { deviceLoginQuery, type DeviceReview } from '../../../device-verification';
import type { SignInPage } from '../../../signin-page';

export const deviceCode = 'BCDFG-HJKLM';
export const launcherName = 'REZICS Library';
export const accountLabel = 'launcher-reader@example.test';
const accountId = '01940000-0000-7000-8000-000000000417';

const readingScopes = [
  'agent_library:read',
  'agent_library:write',
  'agent_progress:read',
  'agent_progress:write',
  'agent_tables:create',
  'agent_tables:read',
  'agent_tables:revise',
] satisfies PersonalAgentScope[];

export const comparisonScopes = [
  'agent_community:read',
  'agent_labels:write',
  'agent_library:read',
  'agent_progress:read',
  'agent_ratings:read',
  'agent_ratings:write',
  'agent_subjects:read',
] satisfies PersonalAgentScope[];

export const diagnosticsRequest = { deviceName: 'Harbor PC', scopes: ['launcher:observe', 'launcher:report'] };

export type DeviceScenario =
  | 'signed-out'
  | 'granted'
  | 'forbidden'
  | 'stale'
  | 'agent'
  | 'comparison'
  | 'voting'
  | 'diagnostics';
export type DeviceRequest = 'viewer' | 'inspect' | 'approve' | 'deny' | 'invalid';

const viewerPath = '/signin/page';
const inspectPath = '/device/verify/inspect';
const decidePath = '/device/verify/decide';
const paths = new Set([viewerPath, inspectPath, decidePath]);

function viewerAdvice(signedOut: boolean): SignInPage {
  return {
    methods: { password: true, passkey: true },
    viewer: signedOut ? { kind: 'signed-out' } : { kind: 'signed-in', account_id: accountId, email: accountLabel },
    continuation: { href: '/device', requires_sign_in: signedOut },
  };
}

export function installDeviceResponses(scenario: DeviceScenario, requests: DeviceRequest[]) {
  const previous = globalThis.fetch;
  const agent = scenario === 'agent' || scenario === 'comparison';
  let pendingReview: string | null = null;
  let stale = scenario === 'stale';
  let decided = false;
  const invalid = () => {
    requests.push('invalid');
    return Response.json({ error: 'invalid_request' }, { status: 400 });
  };

  const handle = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (!paths.has(url.pathname)) return previous(input, init);
    if (url.origin !== window.location.origin || url.search || url.hash) return invalid();

    const request = new Request(input instanceof Request ? input : url, init);
    if (request.method !== 'POST' || request.credentials !== 'same-origin') return invalid();
    request.signal.throwIfAborted();
    const payload: unknown = await request.json().catch(() => null);
    request.signal.throwIfAborted();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return invalid();
    const body = payload as Record<string, unknown>;
    const keys = Object.keys(body).sort().join(',');

    if (url.pathname === viewerPath) {
      if (keys !== 'query' || body.query !== deviceLoginQuery) return invalid();
      requests.push('viewer');
      return Response.json(viewerAdvice(scenario === 'signed-out'));
    }
    if (scenario === 'signed-out') return Response.json({ error: 'access_denied' }, { status: 401 });

    if (url.pathname === inspectPath) {
      if (keys !== 'user_code' || body.user_code !== deviceCode) return invalid();
      requests.push('inspect');
      if (scenario === 'forbidden') return Response.json({ error: 'access_denied' }, { status: 403 });
      if (decided) return Response.json({ error: 'invalid_grant' }, { status: 404 });
      const signature = scenario === 'stale' && !stale ? 'B' : 'A';
      pendingReview = `${'R'.repeat(43)}.${signature.repeat(43)}`;
      if (agent)
        return Response.json({
          review: pendingReview,
          clientId: PERSONAL_AGENT_CLIENT_ID,
          clientName: PERSONAL_AGENT_NAME,
          accountLabel,
          deviceName: 'Reading desk',
          scopes: scenario === 'comparison' ? comparisonScopes : readingScopes,
          lifetimes: PERSONAL_AGENT_LIFETIMES,
        });
      const advice: DeviceReview = {
        review: pendingReview,
        clientId: DEVICE_AUTHORIZATION_CLIENT_ID,
        clientName: launcherName,
        accountLabel,
        ...(scenario === 'diagnostics'
          ? diagnosticsRequest
          : scenario === 'voting'
            ? { deviceName: 'Study tablet', scopes: ['rating:vote', 'subject:read'] }
            : { deviceName: null, scopes: [...DEVICE_AUTHORIZATION_SCOPES] }),
      };
      return Response.json(advice);
    }

    const chooseLifetime = agent && body.decision === 'approve';
    if (
      (chooseLifetime
        ? keys !== 'decision,lifetime,review' || !isPersonalAgentLifetime(body.lifetime)
        : keys !== 'decision,review') ||
      pendingReview === null ||
      body.review !== pendingReview ||
      (body.decision !== 'approve' && body.decision !== 'deny')
    )
      return invalid();

    requests.push(body.decision);
    pendingReview = null;
    if (stale) {
      stale = false;
      return Response.json({ error: 'stale_review' }, { status: 409 });
    }
    decided = true;
    return Response.json({ status: body.decision === 'approve' ? 'approved' : 'denied' });
  };

  const receive = Object.assign(handle, { preconnect: previous.preconnect });
  globalThis.fetch = receive;
  return () => {
    if (globalThis.fetch === receive) globalThis.fetch = previous;
  };
}
