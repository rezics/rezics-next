import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { ContentCredential } from './support/system.ts';
import {
  call,
  createThreadAtomicityWorld,
  fixtureGrant,
  GLOBAL_CONTEXT_RESOURCE,
  requireStatus,
  type ContentThread,
} from './thread-transaction-atomicity-fixture.ts';

test('a published discussion counts votes on distinct, same-name Characters and can close', async () => {
  const { kernel, board, system, governance } = await createThreadAtomicityWorld(
    'poll_' + crypto.randomUUID().replaceAll('-', ''),
  );
  const { author, other } = system.actors;
  try {
    const character = async () => {
      const created = await call<{ subject: { id: string } }>(kernel, author, 'POST', '/v1/subjects', {
        type: 'wd:Q95074',
        labels: { en: 'Same character name' },
      });
      requireStatus(created, 201, 'Create Character');
      return created.body.subject.id;
    };
    const ids = [await character(), await character()];
    const input = {
      title: 'Favorite character',
      placeId: board.placeId,
      kind: 'discussion',
      visibility: 'published',
      body: fromPlainText('', 'blocks'),
      licence: 'MIT',
      subjectIds: [],
      poll: { question: 'Who?', options: ids.map((subjectId) => ({ kind: 'subject', subjectId })) },
    };
    const publish = await call<{ thread: ContentThread }>(kernel, author, 'POST', '/v1/threads', input);
    requireStatus(publish, 201, 'Publish discussion with poll');
    const thread = '/v1/threads/' + publish.body.thread.id;
    const page = await call<{ hasPoll?: true }>(kernel, null, 'GET', thread + '/reading-page');
    requireStatus(page, 200, 'Read published discussion');
    expect(page.body.hasPoll).toBe(true);
    type Poll = {
      options: { id: string; count: number; target: { subjectId: string } }[];
      own: unknown;
      state: string;
    };
    const read = async (actor: ContentCredential | null) => {
      const response = await call<{ poll: Poll }>(kernel, actor, 'GET', thread + '/poll');
      requireStatus(response, 200, 'Read poll');
      return response.body.poll;
    };
    const initial = await read(null);
    expect(initial.own).toBeNull();
    expect(initial.options.map(({ target }) => target.subjectId)).toEqual(ids);
    const [first, second] = initial.options;
    expect(first!.id).not.toBe(second!.id);
    const vote = (optionId: string | null, expectedRevision: number, key = crypto.randomUUID()) =>
      call(kernel, other, 'PUT', thread + '/poll/ballot', { optionId, expectedRevision }, key);
    const key = crypto.randomUUID();
    requireStatus(await vote(first!.id, 0, key), 204, 'Cast');
    requireStatus(await vote(second!.id, 0), 412, 'Reject stale ballot');
    requireStatus(await vote(second!.id, 1), 204, 'Change choice');
    requireStatus(await vote(first!.id, 0, key), 204, 'Replay prior ballot');
    expect((await read(other)).own).toEqual({ optionId: second!.id, revision: 2, hasSelection: true });
    expect((await read(null)).options.map(({ count }) => count)).toEqual([0, 1]);
    requireStatus(await vote(null, 2), 204, 'Withdraw');
    requireStatus(await vote(first!.id, 3), 204, 'Cast again');
    await fixtureGrant(system, GLOBAL_CONTEXT_RESOURCE, governance.actor.accountId, ['moderation:hide']);
    requireStatus(
      await call(kernel, governance, 'POST', '/v1/subjects/' + ids[0] + ':hide', { reason: 'Remove the first option' }),
      200,
      'Hide the selected Character',
    );
    const concealed = await read(other);
    expect(concealed.options.map(({ target }) => target.subjectId)).toEqual([ids[1]!]);
    expect(concealed.own).toEqual({ optionId: null, revision: 4, hasSelection: true });
    requireStatus(await vote(first!.id, 4), 404, 'Conceal the hidden option during casting');
    requireStatus(await vote(null, 4), 204, 'Withdraw the concealed ballot');
    requireStatus(await vote(second!.id, 5), 204, 'Cast a currently visible option');
    requireStatus(await call(kernel, other, 'POST', thread + '/poll:close'), 403, 'Deny closure to a reader');
    requireStatus(await call(kernel, author, 'POST', thread + '/poll:close'), 204, 'Close poll');
    requireStatus(await vote(second!.id, 6), 409, 'Reject closed ballot');
    const closed = await read(null);
    expect(closed.state).toBe('closed');
    expect(closed.options.map(({ count }) => count)).toEqual([1]);
  } finally {
    await system.close();
  }
}, 120_000);
