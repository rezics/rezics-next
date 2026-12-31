import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { parseRequest } from '../../scripts/catalogue-agent/cli.ts';
import { deployment, profile } from '../../scripts/catalogue-agent/deployment.ts';
import { publicSubject } from '../../scripts/catalogue-agent/public-subject.ts';
import { reviewPage, type ReviewHost } from '../../scripts/catalogue-agent/review.ts';

const subject = '01900000-0000-7000-8000-123400000000';
const property = 'schema:author';
const release = 'sha256:' + 'a'.repeat(64);
const batch = {
  client: profile.clientId,
  installation: crypto.randomUUID(),
  generation: crypto.randomUUID(),
  operator: '01900000-0000-7000-8000-123400000001',
  editor: '01900000-0000-7000-8000-123400000002',
  targets: [{ subject, property }],
};

function fixture() {
  const roles: string[] = [];
  const claims = Array.from({ length: 9 }, (_, i) => ({
    id: '01900000-0000-7000-8000-12340000001' + i,
    rank: i === 0 ? 'deprecated' : 'normal',
    property: { id: property, data_type: 'string' },
    value: { type: 'value', content: 'untrusted document text' },
    references: i === 0 || i === 8 ? [] : [{ hash: 'x', parts: [] }],
    qualifiers: [],
    rezics: { release, revision: 1 },
  }));
  const current = {
    id: subject, type: 'schema:Book', revision: 3, release, context: PAGE_GLOBAL_CONTEXT,
    statements: { [property]: claims },
  };
  const host: ReviewHost = {
    deployment: deployment(JSON.stringify(batch)),
    keys: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(15)]]) },
    now: () => 123456,
    async authorize(id) {
      roles.push(id);
      return 'active';
    },
    read: (id) => publicSubject(id, async (request) => {
      expect(request.method).toBe('GET');
      const url = new URL(request.url);
      expect(url.origin + url.pathname).toBe(profile.audience + '/v1/subjects/' + subject);
      expect(url.searchParams.get('context')).toBe(PAGE_GLOBAL_CONTEXT);
      expect(url.searchParams.get('includeDocuments')).toBe('false');
      expect(request.redirect).toBe('error');
      expect(request.credentials).toBe('omit');
      expect(request.headers.has('authorization')).toBe(false);
      expect(request.headers.has('cookie')).toBe(false);
      return Response.json({ subject: current });
    }),
  };
  return { host, current, claims, roles };
}

test('an empty finding page advances only after independent inspection, with guest evidence only', async () => {
  const { host, claims, roles } = fixture();
  const first = await reviewPage(host, { kind: 'prepare' });
  if (first.state !== 'awaiting_editor') throw new Error();
  expect(first.evidence).toMatchObject({ inspected: 8, previewSize: 9, candidates: [] });
  await expect(reviewPage(host, { kind: 'prepare', resume: first.ticket })).rejects.toThrow();
  roles.length = 0;
  const { operation } = parseRequest('dismiss', { password: 'private', packet: first });
  const decision = await reviewPage(host, operation);
  if (decision.state !== 'reviewed' || !decision.resume) throw new Error();
  expect(roles).toEqual([batch.editor, batch.editor]);
  const packet = await reviewPage(host, { kind: 'prepare', resume: decision.resume });
  if (packet.state !== 'awaiting_editor') throw new Error();
  expect(roles.slice(-2)).toEqual([batch.operator, batch.operator]);
  expect(packet.evidence).toMatchObject({
    subject, property, revision: 3, release, offset: 8, inspected: 1,
    candidates: [{ statement: claims[8]!.id, visibleReferences: 0, suggestion: 'check_for_citation' }],
  });
  expect(JSON.stringify(packet)).not.toContain('untrusted document text');
  expect(JSON.stringify(packet)).not.toContain(batch.operator);
  const reviewed = await reviewPage(host, parseRequest('follow-up', { password: 'private', packet }).operation);
  expect(reviewed).toMatchObject({ state: 'reviewed', disposition: 'follow-up', resume: null });
});

test('deployment, current duty, presented page, freshness and selected preview bind the handoff', async () => {
  const { host, claims } = fixture();
  expect(() => deployment(JSON.stringify({ ...batch, operator: batch.editor }))).toThrow();
  expect(() => parseRequest('prepare', { password: 'private', url: profile.audience })).toThrow();
  const first = await reviewPage(host, { kind: 'prepare' });
  if (first.state !== 'awaiting_editor') throw new Error();
  const decide = { kind: 'dismiss', ticket: first.ticket, evidence: first.evidence } as const;
  await expect(reviewPage(host, { ...decide, evidence: {} })).rejects.toThrow();
  await expect(reviewPage({ ...host, now: () => first.expires }, decide)).rejects.toThrow();
  const changed = { ...host.deployment, generation: crypto.randomUUID() };
  await expect(reviewPage({ ...host, deployment: changed }, decide)).rejects.toThrow();
  let active = true;
  await expect(reviewPage({
    ...host,
    async authorize() {
      if (!active) throw new Error('revoked');
      active = false;
      return 'active';
    },
  }, decide)).rejects.toThrow('revoked');
  const accepted = await reviewPage(host, decide);
  if (accepted.state !== 'reviewed' || !accepted.resume) throw new Error();
  claims[8]!.value.content = 'newly disclosed value';
  await expect(reviewPage(host, decide)).rejects.toThrow();
  await expect(reviewPage(host, { kind: 'prepare', resume: accepted.resume })).rejects.toThrow();
  await expect(publicSubject(subject, async () => new Response(null, { status: 403 }))).rejects.toThrow();
  await expect(publicSubject(subject, async () => Response.json('x'.repeat(1024 * 1024)))).rejects.toThrow();
});
