import { recoveryPage } from '../../../services/auth/src/recovery-page';
import { readRegistrationPage } from '../../../services/auth/src/registration-page';
import { signInPage } from '../../../services/auth/src/signin-page';
import { AUTH_PAGE_OPERATION_CLIENT_ID, AUTH_PAGE_OPERATION_SCOPES } from '@rezics/auth-contract';

const accountId = 'screenshot-account';
const now = Date.now();

export const fakePrivacyContactUrl = 'mailto:privacy@example.test';

export type FakeAuthRequest = {
  method: string;
  url: string;
  body: string;
  headers: Record<string, string>;
};

type FakeAuthOptions = {
  onRequest?: (request: FakeAuthRequest) => void | Promise<void>;
  state?: FakeAuthState;
};

export type FakeAuthState = {
  signedOut: boolean;
  sessionFresh: boolean;
  signInSucceeds: boolean;
  signInAccountId: string;
  sessionAccountId: string;
  sessionClientId: string;
  sessionScopes: string[];
  organizationsOpen: boolean;
  denyAccountOperation: boolean;
  dropFirstExecuteResponse: boolean;
  sessionCount: number;
  organizationCount: number;
};

export function createFakeAuthState(overrides: Partial<FakeAuthState> = {}): FakeAuthState {
  return {
    signedOut: false,
    sessionFresh: true,
    signInSucceeds: false,
    signInAccountId: accountId,
    sessionAccountId: accountId,
    sessionClientId: 'login',
    sessionScopes: [],
    organizationsOpen: true,
    denyAccountOperation: false,
    dropFirstExecuteResponse: false,
    sessionCount: 4,
    organizationCount: 1,
    ...overrides,
  };
}

const sessions = [
  {
    id: 'current-session',
    client_id: 'login',
    created_at: new Date(now - 60 * 60 * 1000).toISOString(),
    expires_at: new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString(),
    user_agent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
    current: true,
  },
  {
    id: 'desktop-session',
    client_id: 'rezics-website',
    created_at: new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString(),
    expires_at: new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString(),
    user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
    current: false,
  },
  {
    id: 'phone-session',
    client_id: 'reading-app',
    created_at: new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(),
    expires_at: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
    user_agent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
    client_display_name: 'REZICS Reading Companion',
    current: false,
  },
  {
    id: 'unknown-session',
    client_id: 'unregistered-client',
    created_at: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
    expires_at: new Date(now + 5 * 24 * 60 * 60 * 1000).toISOString(),
    user_agent: 'Unrecognized Client/1.0',
    current: false,
  },
];

export function startFakeAuth(options: FakeAuthOptions = {}) {
  process.env.PRIVACY_CONTACT_URL ??= fakePrivacyContactUrl;
  const state = options.state ?? createFakeAuthState();
  const approvals = new Map<string, { operation: unknown; reference: string }>();
  const results = new Map<string, { operation: unknown; result: { accountId: string } }>();
  let droppedExecuteResponse = false;

  return Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const headers = new Headers({ 'cache-control': 'no-store' });
      const body = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.clone().text();
      await options.onRequest?.({
        method: request.method,
        url: url.pathname + url.search,
        body,
        headers: Object.fromEntries(request.headers.entries()),
      });

      const signedIn =
        !state.signedOut &&
        request.headers
          .get('cookie')
          ?.split(';')
          .some((cookie) => cookie.trim().startsWith('auth_session='));
      if (url.pathname === '/signin/page' && request.method === 'POST') {
        return Response.json(
          signInPage(
            JSON.parse(body).query,
            url.origin,
            signedIn ? { kind: 'signed-in', account_id: state.sessionAccountId, email: null } : { kind: 'signed-out' },
          ),
          { headers },
        );
      }

      if (url.pathname === '/registration-page' && request.method === 'GET') {
        return Response.json(
          await readRegistrationPage({
            readSession: async () =>
              signedIn ? Response.json({ account_id: state.sessionAccountId }) : new Response(null, { status: 401 }),
            passwordLimits: async () => ({ minLength: 8, maxLength: 128 }),
            verificationConfigured: true,
          }),
          { headers },
        );
      }

      if (url.pathname === '/recovery/page' && request.method === 'POST')
        return Response.json(
          recoveryPage(
            JSON.parse(body).stage,
            { minPasswordLength: 8, maxPasswordLength: 128 },
            state.signedOut
              ? { kind: 'signed-out' }
              : { kind: 'signed-in', account_id: state.sessionAccountId, email: null },
          ),
          { headers },
        );

      if (url.pathname === '/signin' && request.method === 'POST') {
        // The page's authPost and Auth's bodyOf use JSON. Native form submissions
        // are unsupported by Auth and must not establish a scoped session here.
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return Response.json({ error: 'invalid_request' }, { status: 415, headers });
        if (new TextEncoder().encode(body).byteLength > 16384)
          return Response.json({ error: 'invalid_request' }, { status: 413, headers });
        let payload: unknown;
        try {
          payload = JSON.parse(body);
        } catch {
          return Response.json({ error: 'invalid_request' }, { status: 400, headers });
        }
        if (
          !payload ||
          typeof payload !== 'object' ||
          Array.isArray(payload) ||
          Object.keys(payload).some((key) => !['email', 'password', 'client_id', 'scope'].includes(key)) ||
          !('email' in payload) ||
          typeof payload.email !== 'string' ||
          !payload.email ||
          payload.email.length > 1024 ||
          !('password' in payload) ||
          typeof payload.password !== 'string' ||
          !payload.password ||
          payload.password.length > 1024 ||
          !('client_id' in payload) ||
          typeof payload.client_id !== 'string' ||
          !('scope' in payload) ||
          !Array.isArray(payload.scope) ||
          !payload.scope.every((scope): scope is string => typeof scope === 'string')
        )
          return Response.json({ error: 'invalid_request' }, { status: 400, headers });
        // Auth normalizes JSON scope arrays as sorted sets, never form strings.
        const scopes = [...new Set(payload.scope)].sort();
        const profileValid =
          payload.client_id === 'login'
            ? scopes.length === 0
            : payload.client_id === AUTH_PAGE_OPERATION_CLIENT_ID &&
              Object.values(AUTH_PAGE_OPERATION_SCOPES).some(
                (allowed) =>
                  allowed.length === scopes.length && allowed.every((scope, index) => scope === scopes[index]),
              );
        if (!profileValid) return Response.json({ error: 'invalid_scope' }, { status: 400, headers });
        if (state.signInSucceeds) {
          state.signedOut = false;
          state.sessionFresh = true;
          state.sessionAccountId = state.signInAccountId;
          state.sessionClientId = payload.client_id;
          state.sessionScopes = scopes;
          headers.append('set-cookie', 'auth_session=fake-fresh-session; Path=/; HttpOnly; SameSite=Lax');
          return Response.json(
            {
              account_id: state.sessionAccountId,
              client_id: state.sessionClientId,
              scope: state.sessionScopes,
              authn_epoch: 0,
              auth_time: Math.floor(Date.now() / 1000),
              amr: ['pwd'],
            },
            { headers },
          );
        }
        return Response.json({ error: 'authentication_denied' }, { status: 401, headers });
      }

      if (url.pathname === '/consent/screenshot-client' && request.method === 'GET')
        return Response.json(
          {
            client_id: 'screenshot-client',
            display_name: 'REZICS Reading Companion',
            scopes: ['openid', 'offline_access'],
            requested: [...new Set((url.searchParams.get('scope') ?? '').split(' ').filter(Boolean))],
            granted: ['openid'],
            pending_reduction: false,
            acting_account: { account_id: state.sessionAccountId, email: 'person@example.test' },
            decisions: { allow: true, decline: true, switch_account: true },
          },
          { headers },
        );

      if (url.pathname === '/session' && request.method === 'GET') {
        if (state.signedOut) return Response.json({ error: 'authentication_required' }, { status: 401, headers });
        return Response.json(
          {
            account_id: state.sessionAccountId,
            client_id: state.sessionClientId,
            scope: state.sessionScopes,
            holdings: { sessions: state.sessionCount, organizations: state.organizationCount },
          },
          { headers },
        );
      }

      if (url.pathname === '/account-management/deletion-page' && request.method === 'POST') {
        if (state.signedOut) return Response.json({ kind: 'signed-out' }, { headers });
        if (
          state.sessionClientId !== AUTH_PAGE_OPERATION_CLIENT_ID ||
          state.sessionScopes.length !== 1 ||
          state.sessionScopes[0] !== AUTH_PAGE_OPERATION_SCOPES.delete[0]
        )
          return Response.json({ kind: 'authentication-required', accountId: state.sessionAccountId }, { headers });
        return Response.json(
          {
            kind: 'review',
            accountId: state.sessionAccountId,
            email: 'reader@example.test',
            handle: 'reader',
            action: 'available',
            policy: 'personal-deletion',
          },
          { headers },
        );
      }

      if (url.pathname === '/security-page' && request.method === 'GET') {
        if (state.signedOut) return Response.json({ error: 'authentication_required' }, { status: 401, headers });
        return Response.json(
          {
            viewer: {
              account_id: state.sessionAccountId,
              session_id: 'current-session',
              client_id: state.sessionClientId,
            },
            sessions: {
              kind: 'ready',
              rows: sessions.slice(0, state.sessionCount).map((row) => ({
                ...row,
                client_display_name: 'client_display_name' in row ? row.client_display_name : null,
                revoke: 'allowed',
              })),
              limit: 64,
              truncated: false,
            },
            passkeys: { kind: 'ready', rows: [], limit: 32, truncated: false },
            actions: { change_password: 'allowed', register_passkey: 'allowed', revoke_other_sessions: 'allowed' },
          },
          { headers },
        );
      }

      if (url.pathname === '/sessions' && request.method === 'GET') {
        if (state.signedOut) return Response.json({ error: 'authentication_required' }, { status: 401, headers });
        return Response.json(
          { sessions: sessions.slice(0, Math.min(sessions.length, state.sessionCount)) },
          { headers },
        );
      }

      if (url.pathname === '/account-operations/approve' && request.method === 'POST') {
        const payload = JSON.parse(body) as { operationKey?: string; operation?: unknown };
        const operationKey = payload.operationKey ?? '';
        const operation = payload.operation as { kind?: string } | undefined;
        if (state.signedOut) return Response.json({ error: 'authentication_required' }, { status: 401, headers });
        if (!state.sessionFresh)
          return Response.json({ error: 'step_up_required', effect_status: 'not_applied' }, { status: 401, headers });
        const requiredScope = operation?.kind === 'organization' ? 'organization:create' : 'account:delete';
        if (
          state.sessionClientId !== AUTH_PAGE_OPERATION_CLIENT_ID ||
          state.sessionScopes.length !== 1 ||
          state.sessionScopes[0] !== requiredScope ||
          (operation?.kind === 'delete' &&
            'accountId' in operation &&
            (operation as { accountId: string }).accountId !== state.sessionAccountId)
        )
          return Response.json(
            { error: 'account_operation_denied', effect_status: 'not_applied' },
            { status: 403, headers },
          );
        if (operation?.kind === 'organization' && !state.organizationsOpen)
          return Response.json({ error: 'platform_closed', effect_status: 'not_applied' }, { status: 403, headers });
        if (state.denyAccountOperation)
          return Response.json(
            { error: 'account_operation_denied', effect_status: 'not_applied' },
            { status: 409, headers },
          );
        const reference =
          operation?.kind === 'delete' ? `bmF0aXZl.${'a'.repeat(43)}` : `approval-${operationKey}.${'a'.repeat(43)}`;
        approvals.set(operationKey, { operation: payload.operation, reference });
        return Response.json({ reference, expiresAt: new Date(Date.now() + 60_000).toISOString() }, { headers });
      }

      if (url.pathname === '/account-operations/execute' && request.method === 'POST') {
        const payload = JSON.parse(body) as { operationKey?: string; operation?: unknown; reference?: string };
        const operationKey = payload.operationKey ?? '';
        const approved = approvals.get(operationKey);
        const previous = results.get(operationKey);
        if (!previous && (!approved || approved.reference !== payload.reference))
          return Response.json({ error: 'account_operation_denied' }, { status: 403, headers });
        const operation = payload.operation as { kind?: string; accountId?: string } | undefined;
        if (
          JSON.stringify(previous?.operation ?? approved?.operation) !== JSON.stringify(payload.operation) ||
          (approved && approved.reference !== payload.reference)
        )
          return Response.json({ error: 'account_operation_denied' }, { status: 403, headers });
        if (previous) {
          if (operation?.kind === 'delete') {
            state.signedOut = true;
            headers.append('set-cookie', 'auth_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
          }
          return Response.json(previous.result, { headers });
        }
        const result = {
          accountId: operation?.kind === 'delete' ? (operation.accountId ?? accountId) : 'created-account',
        };
        results.set(operationKey, { operation: payload.operation, result });
        if (operation?.kind === 'delete') state.signedOut = true;
        if (state.dropFirstExecuteResponse && !droppedExecuteResponse) {
          droppedExecuteResponse = true;
          return Response.json({ error: 'unavailable' }, { status: 503, headers });
        }
        if (operation?.kind === 'delete')
          headers.append('set-cookie', 'auth_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
        return Response.json(result, { headers });
      }

      if (url.pathname === '/sessions/revoke' && request.method === 'POST') {
        const payload = JSON.parse(body) as { session_id?: string };
        if (payload.session_id === 'current-session')
          headers.append('set-cookie', 'auth_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
        return Response.json({}, { headers });
      }

      return new Response('Not Found', { status: 404, headers });
    },
  });
}
