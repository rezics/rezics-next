import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { documentVersion } from '@rezics/document';
import { withPlatformClosedRecognition } from '../src/kernel/platform-closed';
import { readReportRuleOptions } from '../src/report/rule-options';
import { submitReport, validateReport } from '../src/report/submit.server';
import type { SessionEnv } from '../src/session/client';
import type { SessionStore } from '../src/session/store';
import { newCsrfToken } from '../src/session/csrf';

const contentId = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const cookieId = 'a'.repeat(43);
const csrf = newCsrfToken();
const draft = validateReport({
  target: { kind: 'post', id: contentId(1) },
  revisionId: contentId(2),
  reason: 'spam',
  evidence: 'Unsolicited advertising',
  botToken: 'test-proof',
  idempotencyKey: '10203040-5060-4070-8090-102030405060',
});

test('report submission keeps K/D/R/A fixed as stored reports and sessions grow', async () => {
  for (const size of [1, 10, 100]) {
    for (const signedIn of [true, false]) {
      const counts = { K: 0, D: 0, R: 0, A: 0 };
      const events: string[] = [];
      const heldReports = Array.from({ length: size }, (_, n) => ({ reportId: contentId(100 + n) }));
      const sessions = new Map(Array.from({ length: size }, (_, n) => [`session-${n}`, { subject: `reader-${n}` }]));
      sessions.set(cookieId, { subject: 'reader' });
      const stub = {
        async credential() {
          counts.D += 1;
          events.push('session');
          return {
            status: 'active',
            subject: sessions.get(cookieId)!.subject,
            accessToken: 'fresh-token',
            csrfToken: csrf,
          };
        },
        async signedIn() {
          counts.D += 1;
          return { signedIn: true, csrfToken: csrf };
        },
        async create() {
          counts.D += 1;
        },
        async takeLogin() {
          counts.D += 1;
        },
        async end() {
          counts.D += 1;
        },
      };
      const sessionEnv = {
        AUTH_ISSUER: 'https://auth.test',
        API_RESOURCE: 'https://api.test',
        WEBSITE_SCOPES: 'openid',
        WEBSITE_CLIENT_ID: 'report-cost',
        WEBSITE_CLIENT_KEY: 'unused-with-fresh-token',
        SITE_ORIGINS: 'https://site.test',
        SESSIONS: {
          idFromName: (id: string) => id,
          get: (id: string) => {
            expect(sessions.has(id)).toBe(true);
            return stub;
          },
        } as unknown as DurableObjectNamespace<SessionStore>,
        MEDIA: Object.fromEntries(
          ['get', 'head', 'put', 'delete', 'list'].map((method) => [
            method,
            () => {
              counts.R += 1;
            },
          ]),
        ),
      } satisfies Partial<SessionEnv> & { MEDIA: unknown };
      const client = withPlatformClosedRecognition(
        createKernelClient('https://kernel.test', {
          fetch: (async (input, init) => {
            const request = new Request(input, init);
            if (new URL(request.url).origin === 'https://auth.test') counts.A += 1;
            else counts.K += 1;
            events.push(`${request.method} ${new URL(request.url).pathname}`);
            // A regression that enumerates history or sessions is recorded before failing here.
            expect(request.method).toBe('POST');
            expect(new URL(request.url).pathname).toBe('/v1/reports');
            expect(request.headers.get('authorization')).toBe(signedIn ? 'Bearer fresh-token' : null);
            expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(draft.idempotencyKey));
            const { idempotencyKey: _key, ...body } = draft;
            expect(await request.json()).toEqual(body);
            return Response.json(heldReports[0], { status: 201 });
          }) as typeof fetch,
        }),
      );
      const request = new Request('https://site.test/report', {
        method: 'POST',
        headers: {
          origin: 'https://site.test',
          'x-csrf-token': csrf,
          ...(signedIn ? { cookie: `__Host-rezics_session=${cookieId}` } : {}),
        },
      });
      expect(await submitReport(request, sessionEnv, draft, client)).toEqual({
        ok: true,
        reportId: heldReports[0]!.reportId,
      });
      expect(events).toEqual(signedIn ? ['session', 'POST /v1/reports'] : ['POST /v1/reports']);
      expect(counts).toEqual({ K: 1, D: signedIn ? 1 : 0, R: 0, A: 0 });
      expect(heldReports).toHaveLength(size);
      expect(sessions.size).toBe(size + 1);
    }
  }
});

test('a rule citation is a closed choice for a Post or thread, independent of the reported revision', async () => {
  const ruleRef = { postId: contentId(3), revisionId: contentId(4), blockId: 'links' };
  const input = { ...draft, reason: 'realm_rule', ruleRef };
  const { revisionId: _reported, ...withoutRevision } = input;
  expect(validateReport({ ...withoutRevision, target: { kind: 'thread', id: contentId(5) } }).ruleRef).toEqual(ruleRef);
  for (const invalid of [
    { ...draft, reason: 'realm_rule' },
    { ...draft, ruleRef },
    { ...input, ruleRef: { ...ruleRef, blockId: '  ' } },
    { ...input, ruleRef: { ...ruleRef, title: 'A client-supplied title' } },
    { ...input, ruleRef: { ...ruleRef, revisionId: 'latest' } },
    { ...withoutRevision, target: { kind: 'realm', id: contentId(6) } },
    { ...withoutRevision, target: { kind: 'account', id: contentId(6) }, profileVersion: 'a'.repeat(64) },
  ])
    expect(() => validateReport(invalid)).toThrow('Invalid report');
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => {
      const native = new Request(url, init);
      const { idempotencyKey: _key, ...body } = input;
      expect(native.method).toBe('POST');
      expect(await native.json()).toEqual(body);
      return Response.json({ code: 'not_found', status: 404 }, { status: 404 });
    }) as typeof fetch,
  });
  const request = new Request('https://site.test/report', { method: 'POST' });
  expect(await submitReport(request, {}, validateReport(input), client)).toEqual({
    ok: false,
    reason: 'rule-unavailable',
  });
});

test('rule choices read only missing publication context and stop at Global or a mismatched Realm', async () => {
  const [postId, threadId, realmId] = [contentId(1), contentId(2), contentId(3)] as const;
  const pin = { postId: contentId(4), revisionId: contentId(5) };
  const body = {
    version: documentVersion,
    profile: 'text',
    doc: {
      type: 'doc',
      content: [{ type: 'heading', attrs: { id: 'links', level: 2 }, content: [{ type: 'text', text: 'No ads' }] }],
    },
  };
  const community = {
    realmId,
    contextId: null,
    name: 'Readers',
    description: '',
    join: { membership: 'nonmember', action: 'join' },
    avatar: { state: 'none', value: null },
    banner: { state: 'none', value: null },
    members: { state: 'unknown', count: null, version: null },
    rules: { state: 'available', value: { ...pin, body, licence: 'LicenseRef-rezics-terms', sha256: 'a'.repeat(64) } },
  };
  const paths = [`/v1/posts/${postId}`, `/v1/threads/${threadId}`, `/v1/realms/${realmId}/presentation`];
  const reads: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => {
      const request = new Request(url, init);
      const path = new URL(request.url).pathname;
      reads.push(path);
      if (path === paths[0]) return Response.json({ post: { id: postId, threadId, availability: 'available' } });
      if (path === paths[1]) return Response.json({ thread: { id: threadId, placeId: realmId } });
      return Response.json({ community });
    }) as typeof fetch,
  });
  const signal = new AbortController().signal;
  for (const [index, source] of (
    [
      { kind: 'post', id: postId },
      { kind: 'thread', id: threadId },
      { kind: 'place', id: realmId },
    ] as const
  ).entries()) {
    expect(await readReportRuleOptions(client, source, signal)).toEqual({
      state: 'available',
      ...pin,
      sections: [{ blockId: 'links', title: 'No ads', description: '' }],
    });
    expect(reads.splice(0)).toEqual(paths.slice(index));
  }
  expect(await readReportRuleOptions(client, { kind: 'place', id: PAGE_GLOBAL_CONTEXT }, signal)).toEqual({
    state: 'none',
  });
  expect(reads).toHaveLength(0);
  community.realmId = contentId(6);
  expect(await readReportRuleOptions(client, { kind: 'place', id: realmId }, signal)).toEqual({ state: 'unavailable' });
});

test('container report submission sends one exact target and treats concealed targets as refused', async () => {
  const { revisionId: _revision, ...input } = draft;
  for (const kind of ['board', 'space']) {
    expect(() => validateReport({ ...input, target: { kind, id: contentId(1) } })).toThrow('Invalid report');
  }
  for (const [index, kind] of (['subject', 'realm'] as const).entries()) {
    const target = { kind, id: contentId(index + 1) };
    expect(() => validateReport({ ...draft, target })).toThrow('Invalid report');
    const request = new Request('https://site.test/report', { method: 'POST' });
    const data = validateReport({ ...input, target });
    let calls = 0;
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (url, init) => {
        const native = new Request(url, init);
        calls++;
        expect(native.method).toBe('POST');
        expect(new URL(native.url).pathname).toBe('/v1/reports');
        expect(native.headers.get('idempotency-key')).toBe(JSON.stringify(data.idempotencyKey));
        expect(await native.json()).toEqual({
          target,
          reason: 'spam',
          evidence: 'Unsolicited advertising',
          botToken: 'test-proof',
        });
        return Response.json(
          { type: 'https://rezics.com/problems/not_found', code: 'not_found', status: 404 },
          { status: 404 },
        );
      }) as typeof fetch,
    });
    expect(await submitReport(request, {}, data, client)).toEqual({ ok: false, reason: 'forbidden' });
    expect(calls).toBe(1);
  }
});

test('account reports carry the displayed public profile version and handle current-source refusal', async () => {
  const { revisionId: _revision, ...input } = draft;
  const target = { kind: 'account', id: contentId(1) };
  const profileVersion = 'a'.repeat(64);
  const report = validateReport({ ...input, target, profileVersion });
  expect(report).toEqual({ ...input, target, profileVersion });
  for (const invalid of [
    { ...input, target },
    { ...input, target, profileVersion: profileVersion.toUpperCase() },
    { ...input, target, profileVersion: profileVersion.slice(1) },
    { ...draft, target, profileVersion },
    { ...input, profileVersion },
  ]) {
    expect(() => validateReport(invalid)).toThrow('Invalid report');
  }
  const request = new Request('https://site.test/report', { method: 'POST' });
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => {
      const native = new Request(url, init);
      expect(await native.json()).toEqual({
        target,
        profileVersion,
        reason: report.reason,
        evidence: report.evidence,
        botToken: report.botToken,
      });
      return Response.json({ code: 'not_found', status: 404 }, { status: 404 });
    }) as typeof fetch,
  });
  expect(await submitReport(request, {}, report, client)).toEqual({ ok: false, reason: 'profile-unavailable' });
});
