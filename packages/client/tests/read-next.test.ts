import { expect, test } from 'bun:test';
import { changeReadNext, readNextPage } from '@rezics/client/read-next';
import { json, recordingClient } from './recording-client.ts';

const viewer = { accountId: crypto.randomUUID(), authorization: 'Bearer owner' };
const collectionId = crypto.randomUUID();
const memberId = crypto.randomUUID();
const subjectId = crypto.randomUUID();
const collection = (revision: number) => ({
  id: collectionId,
  visibility: 'private',
  membershipKind: 'curated',
  curatorAccountId: viewer.accountId,
  revision,
});
const header = (revision: number) =>
  json(200, {
    ownerManagement: 'owner',
    ownerAccountId: viewer.accountId,
    readNext: true,
    collections: revision ? [collection(revision)] : [],
    next: null,
  });

test('replaying a lost first append keeps the reviewed revision and exact edition after the queue appears', async () => {
  const key = crypto.randomUUID();
  const change = { action: 'add', idempotencyKey: key, revision: 0, subjectId } as const;
  const prepare = (revision: number) => [
    header(revision),
    json(200, { subject: { id: subjectId, type: 'bf:Instance' } }),
    json(201, { collection: collection(1) }),
  ];
  const { client, sent } = recordingClient([
    ...prepare(0),
    json(503, {}),
    ...prepare(2),
    json(201, { member: { id: memberId, subjectId } }, { 'Library-Collection-Revision': '2' }),
  ]);
  await expect(changeReadNext(client, viewer, change)).rejects.toMatchObject({ status: 503 });
  expect(await changeReadNext(client, viewer, change)).toEqual({ collectionId, memberId, revision: 2 });
  expect(sent.every((request) => request.headers.get('authorization') === viewer.authorization)).toBe(true);
  for (const index of [2, 6]) {
    expect((await sent[index]!.json()).readNextFor).toBe(viewer.accountId);
    const append = sent[index + 1]!;
    expect(append.headers.get('if-match')).toBe('"1"');
    expect(append.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await append.json()).toEqual({
      target: { family: 'subject', id: subjectId },
      expectedVisibility: 'private',
    });
  }
});

test('Read next withholds a survivor action, preserves the exact placement and refuses a changed parent', async () => {
  const member = {
    id: memberId,
    subjectId,
    note: 'Read the translation',
    target: { family: 'subject', id: subjectId },
    subject: { id: crypto.randomUUID(), type: 'bf:Instance', label: 'Merged edition' },
  };
  const page = () => json(200, { members: [member], next: 'another-page' });
  const { client } = recordingClient([header(4), page(), header(4), header(4), page(), header(5)]);
  expect(await readNextPage(client, viewer)).toMatchObject({
    members: [{ id: memberId, subjectId: null, type: null, title: null, note: member.note }],
    next: 'another-page',
  });
  await expect(readNextPage(client, viewer)).rejects.toMatchObject({ status: 409 });
});

test('move and remove address one occurrence using the returned parent revision across page boundaries', async () => {
  const after = crypto.randomUUID();
  const deletionId = crypto.randomUUID();
  const { client, sent } = recordingClient([
    header(7),
    json(200, { member: { id: memberId, subjectId } }, { 'Library-Collection-Revision': '9' }),
    header(9),
    new Response(null, {
      status: 204,
      headers: {
        'Library-Collection-Member-Deletion-Revision': '10',
        'Library-Collection-Member-Deletion-Id': deletionId,
      },
    }),
  ]);
  const moved = await changeReadNext(client, viewer, {
    action: 'move',
    memberId,
    after,
    idempotencyKey: crypto.randomUUID(),
    revision: 7,
  });
  const removed = await changeReadNext(client, viewer, {
    action: 'remove',
    memberId,
    idempotencyKey: crypto.randomUUID(),
    revision: moved.revision,
  });
  expect(sent[1]!.headers.get('if-match')).toBe('"7"');
  expect(await sent[1]!.json()).toEqual({ after });
  expect(sent[3]!.method).toBe('DELETE');
  expect(new URL(sent[3]!.url).pathname).toEndWith('/members/' + memberId);
  expect(new URL(sent[3]!.url).searchParams.get('revision')).toBe('9');
  expect(moved).toEqual({ collectionId, memberId, revision: 9 });
  expect(removed).toEqual({ collectionId, memberId, deletionId, revision: 10 });
});
