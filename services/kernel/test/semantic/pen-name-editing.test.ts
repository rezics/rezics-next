import { expect, test } from 'bun:test';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { readCandidateDisclosure } from '../../src/semantic/disclosure.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { createPenNameFixture } from './support/pen-name-fixture.ts';

const {
  pool,
  admin,
  property,
  target,
  call,
  created,
  read,
  page,
  catchUp,
  subjectIds,
  relations,
  inverse,
  candidates,
  proposed,
  statement,
} = await createPenNameFixture();

test('consent statements can be retracted before or after disclosure and cannot be disclosed again', async () => {
  for (const publish of [false, true]) {
    const pen = await created('schema:Person', { [property]: [statement(false)] }, 'person');
    const candidate = pen.statements[property][0].id;
    if (publish) expect((await call('POST', `/v1/statements/${candidate}/disclose`, 'person')).status).toBe(200);
    await catchUp(pen.id);
    expect((await call('POST', `/v1/statements/${candidate}/retract`, 'editor')).status).toBe(403);
    const retracted = await call('POST', `/v1/statements/${candidate}/retract`, 'person');
    expect([retracted.status, retracted.body]).toEqual([200, { candidate, retracted: true }]);
    await catchUp(pen.id);
    for (const as of [undefined, 'person', 'moderator'] as const) {
      expect(subjectIds(await read(pen.id, as))).toEqual([]);
      expect(await page(relations(pen.id), as)).not.toHaveProperty('count');
      expect((await page(inverse(), as)).links.map((row: any) => row.statement)).not.toContain(candidate);
    }
    const client = await admin.connect();
    try {
      expect((await readCandidateDisclosure(client, { subject: pen.id, candidate }))?.disclosed).toBe(false);
    } finally {
      client.release();
    }
    const snapshot = await subjectSource(pool).read(partitionOf(routeOf(pen.id)!), [pen.id]);
    expect(snapshot.subjects[0]!.statements.filter((row) => row.property === property)).toEqual([]);
    expect((await call('POST', `/v1/statements/${candidate}/disclose`, 'person')).status).toBe(409);
    expect((await call('POST', `/v1/statements/${candidate}/retract`, 'person')).status).toBe(200);
  }
});

test('private consent preserves public facts and a sourced replacement publishes through ordinary review', async () => {
  const pen = await created('schema:Person', { [property]: [statement(true)] });
  const original = pen.statements[property][0].id;
  await catchUp(pen.id);
  const own = await proposed(pen.id, 'person');
  expect(own.status).toBe(201);
  expect(subjectIds(await read(pen.id))).toEqual([original]);
  expect(await page(relations(pen.id))).not.toHaveProperty('count');
  const replacement = await proposed(pen.id, 'editor', true);
  expect(replacement.status).toBe(201);
  const decision = await call(
    'POST',
    `/v1/subjects/${pen.id}/candidates/${replacement.body.candidate}:accept`,
    'editor',
    {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    },
  );
  expect(decision.status).toBe(200);
  const listing = await page(candidates(pen.id), 'person');
  const adoption = await call('POST', `/v1/subjects/${pen.id}:adopt`, 'editor', {
    context: GLOBAL_CONTEXT,
    property,
    target,
    mode: 'replace',
    selection: [{ candidate: replacement.body.candidate, rank: 'normal' }],
    expected_head: listing.adoption.head,
  });
  expect(adoption.status, JSON.stringify(adoption.body)).toBe(200);
  await catchUp(pen.id);
  expect(subjectIds(await read(pen.id))).toEqual([replacement.body.candidate]);
  expect(await page(relations(pen.id))).not.toHaveProperty('count');
  expect((await page(inverse())).links.map((row: any) => row.statement)).toContain(replacement.body.candidate);
});

test('disclosure and retraction preserve a Context suppression in relation pages and counts', async () => {
  const pen = await created('schema:Person', { [property]: [statement(false)] }, 'person');
  const candidate = pen.statements[property][0].id;
  const context = await call('POST', '/v1/contexts', 'editor', { labels: { en: 'Private names omitted' } });
  expect(context.status, JSON.stringify(context.body)).toBe(201);
  const contextId = context.body.context.id;
  const suppression = await call('POST', `/v1/subjects/${pen.id}:adopt`, 'editor', {
    context: contextId,
    property,
    target,
    mode: 'suppress',
    selection: [],
    expected_head: null,
  });
  expect(suppression.status, JSON.stringify(suppression.body)).toBe(200);
  expect((await call('POST', `/v1/statements/${candidate}/disclose`, 'person')).status).toBe(200);
  await catchUp(pen.id);
  expect(subjectIds(await read(pen.id))).toEqual([candidate]);
  expect(subjectIds(await read(pen.id, undefined, contextId))).toEqual([]);
  expect((await read(pen.id, undefined, contextId)).relationCounts).not.toHaveProperty(property);
  const forward = await page(`${relations(pen.id)}&context=${contextId}`);
  expect(forward.relations).toEqual([]);
  expect(forward).not.toHaveProperty('count');
  expect((await page(`${inverse()}&context=${contextId}`)).links.map((row: any) => row.statement)).not.toContain(
    candidate,
  );
  expect((await call('POST', `/v1/statements/${candidate}/retract`, 'person')).status).toBe(200);
  await catchUp(pen.id);
  expect(await page(relations(pen.id))).not.toHaveProperty('count');
  expect(await page(`${relations(pen.id)}&context=${contextId}`)).not.toHaveProperty('count');
  expect((await page(`${inverse()}&context=${contextId}`)).links.map((row: any) => row.statement)).not.toContain(
    candidate,
  );
});
