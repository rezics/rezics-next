import { expect, expectTypeOf, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';
import type { KernelClient, ModerationDecisionPage } from '../src/index.ts';

type DecisionPageRead = Awaited<ReturnType<ReturnType<KernelClient['moderation-decisions']>['get']>>['data'];

expectTypeOf<DecisionPageRead>().toEqualTypeOf<ModerationDecisionPage | null>();

const populated: ModerationDecisionPage = {
  id: 'decision-1',
  targetKind: 'post',
  targetId: 'post-1',
  action: 'takedown',
  statement: 'Retained decision statement',
  decidedAt: '2026-11-04T00:00:00.000Z',
  appealDeadline: '2027-05-06T00:00:00.000Z',
  appeal: null,
  viewer: {
    affectedAuthor: true,
    observedAt: '2026-11-04T00:00:00.000Z',
    appeal: { state: 'permitted' },
  },
  targetContext: {
    state: 'available',
    kind: 'thread',
    threadId: 'thread-1',
    postId: 'post-1',
    boardId: 'board-1',
    threadTitle: 'Thread title',
    boardTitle: 'Board title',
  },
};

test('the installed client returns available, concealed and unavailable target context', async () => {
  const pages = [
    populated,
    { ...populated, targetContext: { state: 'concealed' } },
    { ...populated, targetContext: { state: 'unavailable' } },
  ] satisfies ModerationDecisionPage[];
  const { client, sent } = recordingClient(pages.map((page) => Response.json(page)));
  for (const page of pages) {
    const result = await client['moderation-decisions']({ id: 'decision-1' }).get({
      headers: { authorization: 'Bearer access-token' },
    });
    expect(result.error).toBeNull();
    expect(result.data).toEqual(page);
  }
  for (const request of sent) {
    expect(request.url).toBe('https://kernel.test/v1/moderation-decisions/decision-1');
    expect(request.headers.get('authorization')).toBe('Bearer access-token');
  }
});

test('the installed appeal command sends the statement and request credentials', async () => {
  const { client, sent } = recordingClient([Response.json({ id: 'appeal-1' }, { status: 201 })]);
  const headers = { authorization: 'Bearer access-token', 'idempotency-key': 'appeal-key' };
  const result = await client['moderation-decisions']({ id: 'decision-1' }).$appeal.post(
    { statement: 'Please reconsider' },
    { headers },
  );
  expect(result.error).toBeNull();
  expect(result.data).toEqual({ id: 'appeal-1' });
  const request = sent[0]!;
  expect(request.url).toBe('https://kernel.test/v1/moderation-decisions/decision-1:appeal');
  expect(request.method).toBe('POST');
  expect(await request.json()).toEqual({ statement: 'Please reconsider' });
  expect(request.headers.get('authorization')).toBe(headers.authorization);
  expect(request.headers.get('idempotency-key')).toBe(headers['idempotency-key']);
});
