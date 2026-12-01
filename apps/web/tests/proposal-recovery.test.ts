import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { proposalRecoveryInput, readWithdrawnProposals } from '../src/features/catalogue/proposal-recovery';

const account = '00000000-0000-4000-8000-000000000001';
const subject = '00000000-0000-8000-8000-000000000101';
const candidate = '00000000-0000-8000-8000-000000000102';
const proposal = {
  subject,
  subjectLabel: 'The recovered Edition',
  candidate,
  property: 'schema:datePublished',
  deletedAt: '2026-12-01T10:00:00Z',
  purgeAfter: '2026-12-31T10:00:00Z',
};

test('recovery reads an exact owner page and continues an empty native page with the returned Kernel Session', async () => {
  const requests: Request[] = [];
  const cursor = 'withdrawn:+/opaque?continuation';
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return new URL(request.url).searchParams.has('cursor')
        ? Response.json({ proposals: [{ ...proposal, evidence: 'omit this field' }], next: null })
        : Response.json({ proposals: [], next: cursor }, { headers: { 'rezics-session-token': 'session-A' } });
    }) as typeof fetch,
  });
  const first = await readWithdrawnProposals(client, account, 'Bearer native-owner', {});
  expect(first).toEqual({ kind: 'ready', proposals: [], next: cursor, session: 'session-A' });
  if (first.kind !== 'ready' || first.next === null) throw new Error('Expected sparse continuation');
  const second = await readWithdrawnProposals(client, account, 'Bearer native-owner', {
    cursor: first.next,
    ...(first.session ? { session: first.session } : {}),
  });
  expect(second).toEqual({ kind: 'ready', proposals: [proposal], next: null, session: 'session-A' });
  expect(requests.map((request) => request.method)).toEqual(['GET', 'GET']);
  expect(new URL(requests[0]!.url).pathname).toBe(`/v1/accounts/${account}/catalogue/withdrawn-proposals`);
  expect(new URL(requests[0]!.url).searchParams.get('limit')).toBe('20');
  expect(new URL(requests[1]!.url).searchParams.get('cursor')).toBe(cursor);
  expect(requests[1]!.headers.get('authorization')).toBe('Bearer native-owner');
  expect(requests[1]!.headers.get('rezics-session-token')).toBe('session-A');
});

test('recovery never produces controls from refused, repeated, or malformed pages', async () => {
  const response = (body: unknown, status = 200) =>
    createKernelClient('https://kernel.test', {
      fetch: (async () => Response.json(body, { status })) as typeof fetch,
    });
  const read = (body: unknown, status: number, cursor?: string) =>
    readWithdrawnProposals(response(body, status), account, 'Bearer native-owner', { ...(cursor ? { cursor } : {}) });
  expect(await read({ proposals: [proposal], next: null }, 404)).toEqual({ kind: 'denied' });
  expect(await read({ proposals: [proposal], next: 'old' }, 200, 'old')).toEqual({ kind: 'unavailable' });
  const unlabelled = { ...proposal, subjectLabel: null };
  expect(await read({ proposals: [unlabelled], next: null }, 200)).toEqual({
    kind: 'ready',
    proposals: [unlabelled],
    next: null,
  });
  expect(await read({ proposals: [{ ...proposal, subjectLabel: 5 }], next: null }, 200)).toEqual({
    kind: 'unavailable',
  });
  expect(await read({ proposals: [{ ...proposal, purgeAfter: proposal.deletedAt }], next: null }, 200)).toEqual({
    kind: 'unavailable',
  });
  expect(() => proposalRecoveryInput({ accountId: account })).toThrow();
  expect(() => proposalRecoveryInput({ cursor: 'invalid\nheader' })).toThrow();
});
