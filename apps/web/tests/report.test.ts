import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { chromium, type Browser, type Page } from 'playwright';
import { SESSION_HEADER, type KernelClient, type ReadingPageResponse } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import { threadHref } from '../src/threads/thread-href';

const timeout = 300_000;
const clientId = 'rezics-website';
const session = '__Host-rezics_session';
const login = '__Host-rezics_login';
// The API's RFC 8707 resource identifier in tests; production uses https://api.rezics.com.
const resource = 'https://api.rezics.test';
const scopes = ['thread:read', 'report:create', 'account:read'];

// The website client's key, which only the Worker holds, and the issuer's signing key.
const clientKeys = await generateKeyPair('ES256', { extractable: true });
const clientJwk = { ...(await exportJWK(clientKeys.privateKey)), alg: 'ES256', kid: 'website-1' };
const issuerKeys = await generateKeyPair('ES256', { extractable: true });
const issuerJwk = { ...(await exportJWK(issuerKeys.publicKey)), alg: 'ES256', kid: 'issuer-1', use: 'sig' };

type Grant = {
  challenge: string;
  nonce: string;
  redirectUri: string;
  sub: string;
  expiresIn: number;
};
type Family = { sub: string; current: string; expiresIn: number; revoked: boolean };
const codes = new Map<string, Grant>();
const families = new Map<string, Family>();
const assertions = new Set<string>();
const accessTokens: string[] = [];
const accessSubjects = new Map<string, string>();
let counter = 0;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

type ReportBody = Parameters<KernelClient['reports']['post']>[0];
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const reader = id(91);
const metadata = {
  route: 0,
  visibility: 'published',
  securityRevision: '1',
  createdAt: '2026-01-01T00:00:00.000Z',
  boardId: id(1),
  authorId: id(90),
  licence: 'LicenseRef-rezics-terms',
  availability: 'available',
} as const;
function post(n: number, text: string) {
  return {
    ...metadata,
    id: id(n),
    threadId: id(2),
    parentId: null,
    revisionId: id(n + 100),
    revisedAt: null,
    voteCitation: null,
    sha256: 'a'.repeat(64),
    subjectIds: [],
    mediaIds: [],
    body: fromPlainText(text, 'blocks'),
  } satisfies ReadingPageResponse['thread']['firstPost'];
}
const thread = {
  ...metadata,
  id: id(2),
  kind: 'discussion',
  placeId: PAGE_GLOBAL_CONTEXT,
  title: 'A shared reading',
  subjectIds: [],
  firstPost: post(12, 'Opening contribution'),
} satisfies ReadingPageResponse['thread'];
const threadPath = `/en${threadHref(thread)}`;
const reply = post(13, 'Existing contribution');
const ownReply = { ...post(14, 'My contribution'), authorId: reader };
type Call = { method: string; path: string; body: unknown; key: string | null; authorization: string | null };
const calls: Call[] = [];
const receipts = new Map<string, { reporterId: string; report: ReportBody }>();
let refusal: 403 | 422 | 429 | 503 | undefined;
let closed = false;
let scriptLoads = 0;
function problem(status: 403 | 422 | 429 | 503 | 404) {
  const code = (
    {
      403: 'forbidden',
      422: 'validation',
      429: 'rate_limited',
      503: 'dependency_unavailable',
      404: 'not_found',
    } as const
  )[status];
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: status === 429 || status === 503,
    effect_status: 'not_applied',
    request_id: randomUUID(),
  };
}
function reset() {
  calls.length = 0;
  receipts.clear();
  refusal = undefined;
  closed = false;
}

// The signed-in path exchanges a real authorization code with the local test issuer.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/turnstile.js') {
      scriptLoads += 1;
      return new Response(
        `
        let next = 0;
        const widgets = new Map();
        window.turnstile = {
          render(container, options) {
            const id = String(++next);
            container.dataset.sitekey = options.sitekey;
            container.dataset.language = options.language;
            const verify = document.createElement('button');
            verify.type = 'button'; verify.textContent = 'Verify test challenge';
            verify.onclick = () => options.callback('token-' + crypto.randomUUID());
            const expire = document.createElement('button');
            expire.type = 'button'; expire.textContent = 'Expire test challenge';
            expire.onclick = () => options['expired-callback']();
            container.append(verify, expire);
            widgets.set(id, {container, options});
            return id;
          },
          reset(id) { widgets.get(id).options['expired-callback'](); },
          remove(id) { widgets.get(id)?.container.replaceChildren(); widgets.delete(id); }
        };
      `,
        { headers: { 'content-type': 'text/javascript' } },
      );
    }
    const issuer = `${url.origin}/auth`;
    const tokenEndpoint = `${issuer}/token`;
    const client = async (form: URLSearchParams) => {
      if (form.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') return false;
      try {
        // Auth's contract: the registered kid, iss = sub = the client, aud exactly the issuer, at most 120 seconds.
        const { payload, protectedHeader } = await jwtVerify(form.get('client_assertion') ?? '', clientKeys.publicKey, {
          issuer: clientId,
          subject: clientId,
          audience: issuer,
          algorithms: ['ES256'],
          maxTokenAge: '120s',
        });
        if (
          protectedHeader.kid !== clientJwk.kid ||
          payload.aud !== issuer ||
          !payload.jti ||
          assertions.has(payload.jti) ||
          !payload.exp ||
          !payload.iat ||
          payload.exp - payload.iat > 120
        )
          return false;
        assertions.add(payload.jti);
        return true;
      } catch {
        return false;
      }
    };
    const issue = async (family: Family, nonce?: string) => {
      counter += 1;
      const access = `access-${counter}`,
        refresh = `refresh-${counter}`;
      family.current = refresh;
      families.set(refresh, family);
      accessTokens.push(access);
      accessSubjects.set(access, family.sub);
      const body: Record<string, unknown> = {
        access_token: access,
        token_type: 'Bearer',
        expires_in: family.expiresIn,
        refresh_token: refresh,
        scope: ['openid', 'offline_access', ...scopes].join(' '),
      };
      if (nonce !== undefined) {
        body.id_token = await new SignJWT({ nonce })
          .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
          .setIssuer(issuer)
          .setSubject(family.sub)
          .setAudience(clientId)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(issuerKeys.privateKey);
      }
      return json(body);
    };

    if (url.pathname === '/auth/.well-known/openid-configuration')
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: tokenEndpoint,
        jwks_uri: `${issuer}/jwks`,
        revocation_endpoint: `${issuer}/revoke`,
        end_session_endpoint: `${issuer}/end-session`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
        token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      });
    if (url.pathname === '/auth/jwks') return json({ keys: [issuerJwk] });
    if (url.pathname === '/auth/token' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      if (form.get('grant_type') === 'authorization_code') {
        const grant = codes.get(form.get('code') ?? '');
        codes.delete(form.get('code') ?? '');
        const verifier = form.get('code_verifier') ?? '';
        if (
          !grant ||
          form.get('redirect_uri') !== grant.redirectUri ||
          createHash('sha256').update(verifier).digest('base64url') !== grant.challenge
        )
          return json({ error: 'invalid_grant' }, 400);
        return issue({ sub: grant.sub, current: '', expiresIn: grant.expiresIn, revoked: false }, grant.nonce);
      }
      if (form.get('grant_type') === 'refresh_token') {
        const family = families.get(form.get('refresh_token') ?? '');
        // Reusing a rotated refresh token revokes its whole family.
        if (!family || family.revoked || family.current !== form.get('refresh_token')) {
          if (family) family.revoked = true;
          return json({ error: 'invalid_grant' }, 400);
        }
        return issue(family);
      }
      return json({ error: 'unsupported_grant_type' }, 400);
    }
    if (url.pathname === '/auth/revoke' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      const family = families.get(form.get('token') ?? '');
      if (family) family.revoked = true;
      return new Response(null, { status: 200 });
    }
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body = request.method === 'POST' ? await request.json() : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      body,
      key: JSON.parse(request.headers.get('idempotency-key') ?? 'null'),
      authorization: request.headers.get('authorization'),
    });
    if (request.method === 'GET') {
      const viewer = accessSubjects.get(request.headers.get('authorization')?.slice('Bearer '.length) ?? '');
      if (url.pathname === `/v1/threads/${thread.id}/reading-page`) {
        const page = authoredReadingPage(thread, [reply, ownReply]);
        if (!viewer) return json(page);
        return json({
          ...page,
          viewer: { kind: 'account', id: viewer },
          watch: { state: 'current', watching: false },
          currentness: { ...page.currentness, watch: 'current' },
        } satisfies ReadingPageResponse);
      }
      const reportId = url.pathname.match(/^\/v1\/reports\/([^/]+)$/)?.[1];
      if (reportId && url.searchParams.get('view') === 'reporter' && !url.searchParams.has('includeRelatedCases')) {
        const receipt = receipts.get(reportId);
        if (!viewer || receipt?.reporterId !== viewer) return json(problem(403), 403);
        const { report } = receipt;
        return Response.json(
          {
            report: {
              id: reportId,
              target: report.target,
              revisionId: report.revisionId ?? null,
              reason: report.reason,
              evidence: report.evidence ?? null,
              reporterId: viewer,
              createdAt: metadata.createdAt,
              resolvedAt: null,
              outcome: null,
              targetAvailability: 'available',
            },
          },
          { headers: { 'cache-control': 'private, no-store', [SESSION_HEADER]: 'report-test-session' } },
        );
      }
    }
    if (request.method === 'POST' && url.pathname === '/v1/reports') {
      if (refusal)
        return Response.json(
          {
            ...problem(refusal),
            code: closed ? 'platform_closed' : problem(refusal).code,
            title: 'UNTRUSTED KERNEL TEXT',
            detail: 'UNTRUSTED KERNEL TEXT',
          },
          {
            status: refusal,
            headers: { 'content-type': 'application/problem+json', ...(refusal === 429 ? { 'Retry-After': '2' } : {}) },
          },
        );
      const reportId = id(499 + writes().length);
      const reporterId = accessSubjects.get(request.headers.get('authorization')?.slice('Bearer '.length) ?? '');
      if (reporterId) receipts.set(reportId, { reporterId, report: body as ReportBody });
      return Response.json(
        { reportId },
        { status: 201, headers: { location: `/v1/reports/${reportId}`, 'cache-control': 'private, no-store' } },
      );
    }
    return Response.json(problem(404), { status: 404, headers: { 'content-type': 'application/problem+json' } });
  },
});

// The documented command, pointed at the fake through the environment it reads in development.
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      TURNSTILE_SITE_KEY: 'report-test-key',
      TURNSTILE_SCRIPT_URL: `${fake.url.origin}/turnstile.js`,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      WEBSITE_CLIENT_ID: clientId,
      WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
      API_RESOURCE: resource,
      WEBSITE_SCOPES: scopes.join(' '),
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

const setCookie = (response: Response, name: string) =>
  response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));
const cookieValue = (response: Response, name: string) =>
  setCookie(response, name)
    ?.split(';')[0]!
    .slice(name.length + 1);
// Starts a sign-in, answers it as Auth would after the person signs in there, and returns the callback.
async function signIn() {
  const origin = await site();
  const start = await fetch(`${origin}/auth/sign-in?return_to=${encodeURIComponent(threadPath)}`, { redirect: 'manual' });
  const location = new URL(start.headers.get('location')!);
  const params = location.searchParams;
  const code = `code-${randomUUID()}`;
  codes.set(code, {
    challenge: params.get('code_challenge')!,
    nonce: params.get('nonce')!,
    redirectUri: params.get('redirect_uri')!,
    sub: reader,
    expiresIn: 3600,
  });
  const loginCookie = cookieValue(start, login);
  const answer = await fetch(`${params.get('redirect_uri')}?code=${code}&state=${params.get('state')}`, {
    redirect: 'manual',
    headers: loginCookie ? { cookie: `${login}=${loginCookie}` } : {},
  });
  return { answer, session: cookieValue(answer, session) };
}

let browser: Browser | undefined;
async function open(signedIn = false): Promise<{ page: Page; access: string | undefined }> {
  const auth = signedIn ? await signIn() : undefined;
  if (auth) {
    expect([302, 303], 'OpenID callback setup').toContain(auth.answer.status);
    expect(auth.session, 'signed-in session setup').toBeTruthy();
  }
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    javaScriptEnabled: true,
  });
  if (auth?.session)
    await context.addCookies([
      {
        name: session,
        value: auth.session,
        domain: '127.0.0.1',
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      },
    ]);
  const page = await context.newPage();
  await page.goto(`${origin}${threadPath}`, { waitUntil: 'networkidle' });
  await hydrated(page);
  return { page, access: auth ? accessTokens.at(-1) : undefined };
}
async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}
afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await server?.stop();
});
const writes = () => calls.filter((call) => call.method === 'POST' && call.path === '/v1/reports');
const submit = (page: Page) => page.getByRole('button', { name: 'Submit report', exact: true });
const details = (page: Page) => page.getByRole('textbox', { name: 'Additional details' });
const moreActions = (page: Page, postId: string) =>
  page.locator(`#post-${postId}`).getByRole('button', { name: 'More actions', exact: true });
async function report(page: Page, postId = reply.id) {
  await moreActions(page, postId).click();
  await page.getByRole('menuitem', { name: 'Report', exact: true }).click();
  await page.getByRole('dialog', { name: 'Report this content', exact: true }).waitFor();
}
async function verify(page: Page) {
  await page.getByRole('button', { name: 'Verify test challenge', exact: true }).click();
}
async function eventually(check: () => boolean) {
  const deadline = Date.now() + 15_000;
  while (!check() && Date.now() < deadline) await Bun.sleep(50);
  expect(check()).toBe(true);
}

test(
  'a reply report opens a private receipt only for the signed-in author of the report',
  async () => {
    for (const signedIn of [false, true]) {
      reset();
      const { page, access } = await open(signedIn);
      try {
        const loads = scriptLoads;
        expect(await page.locator('script[src*="turnstile"]').count()).toBe(0);
        await report(page);
        await page.getByRole('radio', { name: 'Spam', exact: true }).click();
        await details(page).fill('Repeated unsolicited advertisements');
        await verify(page);
        expect(await page.locator('[data-sitekey="report-test-key"][data-language="en"]').count()).toBe(1);
        await submit(page).click();
        await page.getByRole('status', { name: 'Thank you for your report.', exact: true }).waitFor();
        expect(writes()).toHaveLength(1);
        expect(writes()[0]).toMatchObject({ path: '/v1/reports', authorization: signedIn ? `Bearer ${access}` : null });
        expect(writes()[0]!.key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
        expect(writes()[0]!.body).toEqual({
          target: { kind: 'post', id: id(13) },
          revisionId: id(113),
          reason: 'spam',
          evidence: 'Repeated unsolicited advertisements',
          botToken: expect.stringMatching(/^token-/),
        });
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        const receipt = page.getByRole('link', { name: 'View report status', exact: true });
        if (signedIn) {
          const receiptPath = `/en/moderation/reports/${id(500)}`;
          expect(await receipt.getAttribute('href')).toBe(receiptPath);
          await receipt.click();
          await page.waitForURL((url) => url.pathname === receiptPath);
          const status = page.getByRole('article', { name: 'Your report', exact: true });
          await status.getByText('Repeated unsolicited advertisements', { exact: true }).waitFor();
          expect(calls.filter((call) => call.path === `/v1/reports/${id(500)}`)).toEqual([
            expect.objectContaining({ method: 'GET', authorization: `Bearer ${access}` }),
          ]);
          continue;
        }
        expect(await receipt.count()).toBe(0);
        await report(page, thread.firstPost.id);
        await page.getByRole('radio', { name: 'Off topic', exact: true }).click();
        await verify(page);
        await submit(page).click();
        await eventually(() => writes().length === 2);
        expect(writes()[1]!.body).toMatchObject({
          target: { kind: 'thread', id: thread.id },
          revisionId: thread.firstPost.revisionId,
          reason: 'off_topic',
        });
        expect(scriptLoads - loads).toBe(1);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  'a report cannot be sent before verification',
  async () => {
    reset();
    const { page } = await open();
    try {
      await report(page);
      await page.getByRole('radio', { name: 'Spam', exact: true }).click();
      expect(await submit(page).isDisabled()).toBe(true);
      expect(writes()).toHaveLength(0);
      await verify(page);
      expect(await submit(page).isEnabled()).toBe(true);
      await page.getByRole('button', { name: 'Expire test challenge' }).click();
      expect(await submit(page).isDisabled()).toBe(true);
      expect(writes()).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'illegal and other reasons require details of at most 4096 characters',
  async () => {
    reset();
    const { page } = await open();
    try {
      await report(page);
      await verify(page);
      for (const reason of ['Illegal activity', 'Other']) {
        await details(page).fill('');
        await page.getByRole('radio', { name: reason, exact: true }).click();
        expect(await submit(page).isDisabled()).toBe(true);
        await details(page).fill('   ');
        expect(await submit(page).isDisabled()).toBe(true);
        expect(await details(page).getAttribute('maxlength')).toBe('4096');
        await details(page).fill('x'.repeat(4096));
        expect(await submit(page).isEnabled()).toBe(true);
      }
      await submit(page).click();
      await eventually(() => writes().length === 1);
      expect(writes()[0]!.body).toMatchObject({ reason: 'other', evidence: 'x'.repeat(4096) });
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a refused report stays editable while an uncertain delivery offers only the original retry',
  async () => {
    for (const [status, gate, message] of [
      [403, false, 'You do not have permission to report this content.'],
      [422, false, 'Review the reason and details, then try again.'],
      [429, false, 'Wait 2 seconds before sending this report again.'],
      [503, false, 'We couldn’t confirm whether your report arrived.'],
      [403, true, 'This part of REZICS is not open yet.'],
    ] as const) {
      reset();
      refusal = status;
      closed = gate;
      const { page } = await open();
      try {
        await report(page);
        await page.getByRole('radio', { name: 'Other', exact: true }).click();
        await details(page).fill('Keep my report');
        await verify(page);
        await submit(page).click();
        const feedback = page.getByRole('alert').filter({ hasText: message });
        await feedback.waitFor();
        expect(await feedback.innerText()).not.toContain('UNTRUSTED KERNEL TEXT');
        refusal = undefined;
        if (status === 503) {
          await page.getByRole('dialog').waitFor({ state: 'hidden' });
          const retry = feedback.getByRole('button', { name: 'Retry same request', exact: true });
          expect(await retry.isDisabled()).toBe(true);
          await verify(page);
          await retry.click();
          await page.getByRole('status').filter({ hasText: 'Thank you for your report.' }).waitFor();
        } else {
          expect(await details(page).inputValue()).toBe('Keep my report');
          expect(await page.getByRole('radio', { name: 'Other', exact: true }).isChecked()).toBe(true);
          expect(await submit(page).isDisabled()).toBe(true);
          await verify(page);
          await submit(page).click();
          await page.getByRole('status', { name: 'Thank you for your report.', exact: true }).waitFor();
        }
        expect(writes()).toHaveLength(2);
        expect(writes()[0]!.key).toBeTruthy();
        expect(writes()[1]!.key).toBe(writes()[0]!.key);
        const first = writes()[0]!.body as Record<string, unknown>;
        const second = writes()[1]!.body as Record<string, unknown>;
        expect(second).toEqual({ ...first, botToken: second.botToken });
        expect(second.botToken).not.toBe(first.botToken);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  "the author's own post offers no report",
  async () => {
    reset();
    const { page } = await open(true);
    try {
      await moreActions(page, ownReply.id).click();
      await page.getByRole('menuitem', { name: 'Copy link', exact: true }).waitFor();
      expect(await page.getByRole('menuitem', { name: 'Report', exact: true }).count()).toBe(0);
      expect(writes()).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
