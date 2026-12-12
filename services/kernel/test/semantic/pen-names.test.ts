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
  snak,
  reference,
} = await createPenNameFixture();

test('a pen name or collective name is an agent with its own page and credits', async () => {
  for (const type of ['schema:Person', 'schema:Organization']) {
    const pen = await created(type);
    const work = await created('schema:Book', {
      'schema:author': [{ ...snak('schema:author', pen.id), references: [reference] }],
    });
    await catchUp(work.id);
    expect((await read(pen.id)).id).toBe(pen.id);
    const credits = await page(`/v1/subjects/${pen.id}/links?property=schema%3Aauthor`);
    expect(credits.links.map((row: any) => row.subject)).toEqual([work.id]);
    expect(credits).not.toHaveProperty('count');
    expect((await page(`/v1/subjects/${target}/links?property=schema%3Aauthor`)).links).toEqual([]);
  }
});

test('a sourced pen-name link is a public fact like any relation', async () => {
  const pen = await created();
  const proposal = await proposed(pen.id, 'editor', true);
  expect(proposal.status, JSON.stringify(proposal.body)).toBe(201);
  expect(subjectIds(await read(pen.id))).toEqual([]);
  const decision = await call('POST', `/v1/subjects/${pen.id}/candidates/${proposal.body.candidate}:accept`, 'editor', {
    context: GLOBAL_CONTEXT,
    expected_head: null,
  });
  expect(decision.status, JSON.stringify(decision.body)).toBe(200);
  const adoption = await call('POST', `/v1/subjects/${pen.id}:adopt`, 'editor', {
    context: GLOBAL_CONTEXT,
    property,
    target,
    mode: 'replace',
    selection: [{ candidate: proposal.body.candidate, rank: 'normal' }],
    expected_head: null,
  });
  expect(adoption.status, JSON.stringify(adoption.body)).toBe(200);
  await catchUp(pen.id);
  expect(subjectIds(await read(pen.id))).toEqual([proposal.body.candidate]);
  expect(await page(relations(pen.id))).not.toHaveProperty('count');
  expect((await page(inverse())).links.map((row: any) => row.statement)).toContain(proposal.body.candidate);
});

test('an unsourced pen-name link is accepted only from the people behind it and stays private', async () => {
  const pen = await created();
  const refused = await proposed(pen.id, 'editor');
  expect([refused.status, refused.body.code, refused.body.errors]).toEqual([
    400,
    'invalid_request',
    [{ pointer: '/statement/references', code: 'required' }],
  ]);
  const own = await proposed(pen.id, 'person');
  expect(own.status, JSON.stringify(own.body)).toBe(201);
  expect(subjectIds(await read(pen.id))).toEqual([]);
  for (const as of ['person', 'moderator'] as const) {
    expect(subjectIds(await read(pen.id, as))).toEqual([own.body.candidate]);
    expect((await page(candidates(pen.id), as)).candidates.map((row: any) => row.id)).toEqual([own.body.candidate]);
    expect(await page(relations(pen.id), as)).not.toHaveProperty('count');
    expect((await page(inverse(), as)).links.map((row: any) => row.statement)).toContain(own.body.candidate);
  }
  expect((await call('POST', `/v1/statements/${own.body.candidate}/disclose`, 'editor')).status).toBe(403);
});

test('a private pen-name link appears in no view, page, count or graph read until its person discloses it', async () => {
  const pen = await created('schema:Organization', { [property]: [statement(false)] }, 'person');
  const candidate = pen.statements[property][0].id;
  const context = await call('POST', '/v1/contexts', 'editor', { labels: { en: 'Another view' } });
  expect(context.status, JSON.stringify(context.body)).toBe(201);
  const contextId = context.body.context.id;
  for (const as of [undefined, 'editor'] as const) {
    expect(subjectIds(await read(pen.id, as))).toEqual([]);
    expect((await read(pen.id, as)).relationCounts).not.toHaveProperty(property);
    expect(subjectIds(await read(pen.id, as, contextId))).toEqual([]);
    expect((await page(candidates(pen.id), as)).candidates).toEqual([]);
    expect((await page(relations(pen.id), as)).relations).toEqual([]);
    expect(await page(relations(pen.id), as)).not.toHaveProperty('count');
    expect((await page(inverse(), as)).links.map((row: any) => row.statement)).not.toContain(candidate);
    expect((await page(`/v1/subjects/${target}/links`, as)).links.map((row: any) => row.statement)).not.toContain(
      candidate,
    );
  }
  const before = await subjectSource(pool).read(partitionOf(routeOf(pen.id)!), [pen.id]);
  expect(before.subjects[0]!.statements.filter((row) => row.property === property)).toEqual([]);
  const client = await admin.connect();
  try {
    expect((await readCandidateDisclosure(client, { subject: pen.id, candidate }))?.disclosed).toBe(false);
  } finally {
    client.release();
  }
  const disclosed = await call('POST', `/v1/statements/${candidate}/disclose`, 'person');
  expect([disclosed.status, disclosed.body]).toEqual([200, { candidate, disclosed: true }]);
  await catchUp(pen.id);
  for (const as of [undefined, 'editor'] as const) {
    expect(subjectIds(await read(pen.id, as))).toEqual([candidate]);
    expect((await read(pen.id, as)).relationCounts).not.toHaveProperty(property);
    expect(subjectIds(await read(pen.id, as, contextId))).toEqual([candidate]);
    expect((await page(candidates(pen.id), as)).candidates.map((row: any) => row.id)).toEqual([candidate]);
    expect(await page(relations(pen.id), as)).not.toHaveProperty('count');
    expect((await page(inverse(), as)).links.map((row: any) => row.statement)).toContain(candidate);
  }
  const disclosure = await admin.connect();
  try {
    expect((await readCandidateDisclosure(disclosure, { subject: pen.id, candidate }))?.disclosed).toBe(true);
  } finally {
    disclosure.release();
  }
  expect((await call('POST', `/v1/statements/${candidate}/disclose`, 'person')).status).toBe(200);
});
