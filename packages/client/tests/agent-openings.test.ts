import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';
import { agentAccount } from './agent-token.ts';

const origin = 'https://kernel.test';
const accountId = crypto.randomUUID();
const account = { origin, ...agentAccount(accountId) };
const topics = ['openings'] as const;
const id = crypto.randomUUID();
const intentId = crypto.randomUUID();
const activityId = crypto.randomUUID();
const roundId = crypto.randomUUID();
const windowId = crypto.randomUUID();
const intent = { activityIds: [activityId], seats: 2, ceiling: 12000, noticeHours: 24 };

function transport(...replies: unknown[]) {
  const sent: Request[] = [];
  const fetcher = (async (input, init) => {
    sent.push(new Request(input, init));
    return Response.json(replies.shift());
  }) as typeof fetch;
  return { sent, fetch: fetcher };
}

test('only an opted-in viewer can bring saved requests into a session, including after a sparse page', async () => {
  const cursor = 'private.scope-2';
  const standingId = crypto.randomUUID();
  const first = { items: [], standingRequests: [], nextCursor: cursor };
  const second = { items: [], standingRequests: [{ standingId, revision: 1 }], nextCursor: null };
  const { sent, fetch } = transport(first, second, second);
  const query = { view: 'standing' };
  for (const options of [{ ...account }, { origin, topics, token: account.token }, { origin, accountId, topics }]) {
    const agent = rezicsAgent({ ...options, fetch, access: 'publish' });
    expect(agent.tools.some((tool) => tool.name === 'opening_read')).toBe(false);
    await expect(agent.call('opening_read', query)).rejects.toThrow('disabled');
  }
  const agent = rezicsAgent({ ...account, topics, fetch });
  await expect(agent.call('opening_read', { view: 'mine', standingId })).rejects.toThrow();
  expect(sent).toHaveLength(0);
  expect(await agent.call('opening_read', query)).toEqual(first);
  expect(await agent.call('opening_read', { ...query, cursor })).toEqual(second);
  const next = new URL(sent[1]!.url);
  expect(next.pathname).toBe('/v1/openings');
  expect(Object.fromEntries(next.searchParams)).toEqual({ ...query, cursor });
  expect(sent[1]!.headers.get('authorization')).toBe('Bearer ' + account.token);
  await expect(agent.call('opening_read', {})).rejects.toThrow('scope');
});

test('a private poll review pins the request and round and distinguishes no available dates from no reply', async () => {
  const start = Date.now() + 7 * 86_400_000;
  const window = { id: windowId, start, end: start + 3600000, available: true, activityIds: [activityId] };
  const detail = {
    id,
    version: 3,
    title: 'Late show',
    venue: 'Riverside',
    timezone: 'Asia/Shanghai',
    description: '',
    currency: 'CNY',
    exponent: 2,
    visibility: 'listed',
    phase: 'poll',
    full: false,
    owned: false,
    requested: true,
    booked: false,
    activities: [{ id: activityId, title: 'River', version: '35mm', room: 'A', min: 2, capacity: 20, price: 9000 }],
    windows: [window],
    round: { roundId, deadline: start - 86_400_000 },
    mine: { intentId, intent: { ...intent, bid: 10500 }, eligibleWindowIds: [windowId], standbyActivityIds: [] },
  };
  const page = { items: [], detail, nextCursor: null };
  const answered = { ...page, detail: { ...detail, mine: { ...detail.mine, availableWindowIds: [] } } };
  const expired = { ...page, detail: { ...detail, round: { roundId, deadline: Date.now() - 1 } } };
  const { sent, fetch } = transport(page, page, page, page, answered, expired);
  const agent = rezicsAgent({ ...account, topics, fetch });
  const change = { kind: 'respond', id, roundId, intentId, windowIds: [] };
  for (const stale of [{ roundId: crypto.randomUUID() }, { intentId: crypto.randomUUID() }, { windowIds: [id] }])
    await expect(agent.call('opening_prepare', { change: { ...change, ...stale } })).rejects.toThrow('current');
  expect(await agent.call('opening_prepare', { change })).toMatchObject({
    change,
    review: {
      windows: [],
      declined: [window],
      previous: { ...intent, bid: 10500 },
      offers: [{ activityId, seats: 2, unitPrice: 10500, total: 21000 }],
      deadline: detail.round.deadline,
    },
  });
  await expect(agent.call('opening_prepare', { change })).rejects.toThrow('prior reply');
  await expect(agent.call('opening_prepare', { change })).rejects.toThrow('deadline');
  for (const request of sent) {
    expect(request.method).toBe('GET');
    expect(request.url).toBe(origin + '/v1/openings?id=' + id);
  }
});

test('one reviewed set of terms survives retries without granting a new ceiling, identity or commitment', async () => {
  const change = { kind: 'request' as const, id, version: 3, intentId: null, intent };
  const key = crypto.randomUUID();
  const openingSelection = structuredClone({ origin, accountId, key, change });
  const receipt = { id, version: 3 };
  const { sent, fetch } = transport(receipt, receipt, { ...receipt, id: crypto.randomUUID() });
  const options = { ...account, topics, fetch };
  const write = { ...options, openingSelection, access: 'draft' as const };
  for (const host of [
    { ...options, access: 'publish' as const },
    { ...options, openingSelection },
  ])
    await expect(rezicsAgent(host).call('opening_apply', { change })).rejects.toThrow('disabled');
  expect(() => rezicsAgent({ ...write, ...agentAccount() })).toThrow('selection');
  expect(() => rezicsAgent({ ...write, origin: 'https://other.test' })).toThrow('selection');
  const agent = rezicsAgent(write);
  const commitment = { kind: 'confirm', id, roundId, intentId, activityId, accept: true };
  await expect(agent.call('opening_prepare', { change: commitment })).rejects.toThrow('Invalid arguments');
  await expect(agent.call('opening_apply', { change, key })).rejects.toThrow('Invalid arguments');
  openingSelection.change.intent.ceiling++;
  await expect(agent.call('opening_apply', { change: openingSelection.change })).rejects.toThrow('exact change');
  expect(sent).toHaveLength(0);
  expect(JSON.stringify(await agent.call('rezics_capabilities', {}))).not.toContain(key);
  for (let i = 0; i < 2; i++) expect(await agent.call('opening_apply', { change })).toEqual(receipt);
  await expect(agent.call('opening_apply', { change })).rejects.toThrow('receipt');
  for (const request of sent) {
    expect(request.method).toBe('POST');
    expect(request.url).toBe(origin + '/v1/openings');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual(change);
  }
});
