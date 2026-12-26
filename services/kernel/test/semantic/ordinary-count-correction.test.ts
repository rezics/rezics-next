import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createDeletionFixture } from './support/deletion-fixture.ts';

const f = await createDeletionFixture();
beforeAll(f.setup);
afterAll(f.close);

const characters = 'rezics:characterCount';
const words = 'schema:wordCount';
const chapters = 'rezics:chapterCount';
const quantity = (amount: number) => ({ amount: `+${amount}`, unit: '1' });
const edit = (property: string, expectedCandidate: string | null, amount: number | null) => ({
  property,
  expectedCandidate,
  statement: amount === null ? null : f.snak(property, quantity(amount)),
});

async function create(type: 'schema:Book' | 'bf:Instance', statements = {}) {
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type,
    labels: { en: 'Ordinary counts' },
    statements,
  });
  f.status(created, 201);
  return created.body.subject;
}

test('a title editor saves independent Wiki counts and clears one selection without losing the contribution', async () => {
  const subject = (await create('schema:Book')).id;
  const path = `/v1/subjects/${subject}`;
  const counts = `${path}/counts`;
  const key = `"${randomUUID()}"`;
  const body = edit(characters, null, 1400000);
  const [saved, zero] = await Promise.all([
    f.call('PATCH', counts, 'owner', body, key),
    f.call('PATCH', counts, 'owner', edit(chapters, null, 0)),
  ]);
  f.status(saved, 200);
  f.status(zero, 200);
  expect(saved.headers.get('rezics-session-token')).toBeTruthy();
  expect(saved.body).toMatchObject({ subject, property: characters, candidate: expect.any(String) });
  const { candidate, revision } = saved.body;
  const history = `${path}/revisions/${revision}`;
  const detail = await f.call('GET', history);
  f.status(detail, 200);
  expect(detail.body.change).toMatchObject({
    kind: 'candidate',
    candidate,
    property: characters,
    reading: { selected: true, decision: { verdict: 'accept' } },
  });
  await f.caughtUp(subject);
  const visible = await f.call('GET', path);
  f.status(visible, 200);
  expect(visible.body.subject.statements[characters]).toMatchObject([
    { id: candidate, value: { content: quantity(1400000) } },
  ]);

  const takeover = await f.call('PATCH', counts, 'owner', edit(characters, candidate, 1400000));
  f.status(takeover, 200);
  expect(takeover.body.candidate).not.toBe(candidate);
  const clear = edit(characters, takeover.body.candidate, null);
  const cleared = await f.call('PATCH', counts, 'owner', clear);
  f.status(cleared, 200);
  expect(cleared.body.candidate).toBeNull();
  const removed = await f.call('GET', `${path}/revisions/${cleared.body.revision}`);
  f.status(removed, 200);
  expect(removed.body.change).toMatchObject({
    kind: 'adoption',
    context: GLOBAL_CONTEXT,
    head: 3,
    property: characters,
    mode: 'replace',
    selection: [],
  });
  expect((await f.call('GET', history)).body.change.reading.selected).toBe(false);
  const replay = await f.call('PATCH', counts, 'owner', body, key);
  f.status(replay, 200);
  expect(replay.body).toEqual(saved.body);
  f.status(await f.call('PATCH', counts, 'owner', clear), 412);
  f.status(await f.call('PATCH', counts, 'owner', edit(characters, null, 1), key), 422);
  const current = await f.current(subject);
  expect(current.statements[characters] ?? []).toEqual([]);
  expect(current.statements[chapters]).toMatchObject([{ id: zero.body.candidate, value: { content: quantity(0) } }]);
  expect(await f.revisions(subject)).toHaveLength(5);
});

test('two corrections of one compact Edition count cannot both take effect', async () => {
  const edition = await create('bf:Instance', { [words]: [f.snak(words, quantity(27))] });
  const expected = edition.statements[words][0].id;
  const counts = `/v1/subjects/${edition.id}/counts`;
  const attempts = await Promise.all(
    [28, 29].map((value) =>
      f.call('PATCH', counts, 'owner', {
        property: words,
        expectedCandidate: expected,
        statement: f.cited(words, quantity(value)),
      }),
    ),
  );
  expect(attempts.map((reply) => reply.status).sort()).toEqual([200, 412]);
  const winner = attempts.findIndex((reply) => reply.status === 200);
  expect(attempts[1 - winner]!.body.code).toBe('precondition_failed');
  const candidate = attempts[winner]!.body.candidate;
  expect((await f.current(edition.id)).statements[words]).toMatchObject([
    { id: candidate, value: { content: quantity(28 + winner) }, references: [expect.anything()] },
  ]);
  expect(await f.revisions(edition.id)).toHaveLength(2);
  f.status(await f.call('DELETE', f.path({ subject: edition.id, candidate }), 'owner'), 200);
  for (const previous of [candidate, null])
    f.status(await f.call('PATCH', counts, 'owner', edit(words, previous, 30)), 404);
});

test('direct count authority is narrow and checked again on replay', async () => {
  const subject = (await create('schema:Book')).id;
  const counts = `/v1/subjects/${subject}/counts`;
  const body = edit(chapters, null, 12);
  const key = `"${randomUUID()}"`;
  f.status(await f.call('PATCH', counts, 'editor', body), 403);
  f.status(await f.call('PATCH', `/v1/subjects/${await f.person()}/counts`, 'owner', body), 400);
  for (const invalid of [
    { ...body, property: words },
    { ...body, statement: null },
    { ...body, statement: f.snak(chapters, { amount: '+1.5', unit: '1' }) },
    { ...body, statement: f.snak(chapters, { amount: '+2', unit: '2' }) },
    { ...body, expectedCandidate: undefined },
    edit('schema:numberOfPages', null, 1),
  ])
    f.status(await f.call('PATCH', counts, 'owner', invalid), 400);
  f.status(await f.call('PATCH', counts, 'owner', body, key), 200);
  const resource = { route: 0, id: GLOBAL_CONTEXT };
  await f.real.revoke(resource, 'owner', 'statement:propose');
  try {
    f.status(await f.call('PATCH', counts, 'owner', body, key), 403);
  } finally {
    await f.real.grant(resource, 'owner', 'statement:propose');
  }
  expect(await f.revisions(subject)).toHaveLength(2);
});
