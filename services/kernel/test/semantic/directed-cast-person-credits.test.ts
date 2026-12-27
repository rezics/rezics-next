import { beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { createRealAccess } from './real-access.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { disclosedRelationStatement, linkProjection } from '../../src/semantic/links.ts';
import { createReleasedRelationDirectionResolver } from '../../src/semantic/released-relation-direction.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { openSemanticTestDatabase } from './support/database.ts';

const { pool, admin } = openSemanticTestDatabase();
const accounts = { editor: '019a1b2c-3d4e-7f00-8a00-ed170e000001' };
const actions = ['subject:create', 'subject:read', 'statement:propose', 'moderation:hide', 'moderation:takedown'];
const realAccess = await createRealAccess(admin, accounts, actions);
const tokens: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(13)]]) };
const kernel = createKernel({
  pool,
  receiptKeys: testReceiptKeys(),
  access: realAccess.access,
  tokens,
  routeKey: new Uint8Array(32).fill(14),
  writeRate: realAccess.writeRate,
});

beforeAll(async () => {
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'subject:create');
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'statement:propose');
  expect(await bootstrapRelease(pool, bundledRelease)).toBe(bundledDigest);
});

async function call(method: string, path: string, body?: unknown) {
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${realAccess.bearer('editor')}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(method === 'POST' ? { 'idempotency-key': `"${randomUUID()}"` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return { response, body: (await response.json()) as Record<string, any> };
}

const statement = (property: string, content: unknown, qualifiers: unknown[] = []) => ({
  property: { id: property },
  value: { type: 'value', content },
  ...(qualifiers.length ? { qualifiers } : {}),
});

async function create(type: string, label: string, statements?: Record<string, unknown[]>) {
  const result = await call('POST', '/v1/subjects', {
    type,
    labels: { en: label },
    ...(statements ? { statements } : {}),
  });
  expect(result.response.status, JSON.stringify(result.body)).toBe(201);
  expect((await linkProjection(pool).run(partitionOf(routeOf(result.body.subject.id)!))).status).not.toBe('busy');
  return result.body.subject as { id: string; statements: Record<string, any[]> };
}

test('released inverse descriptors keep the original cast property and pin qualifiers to one statement', async () => {
  const directions = createReleasedRelationDirectionResolver(bundledRelease, bundledDigest);
  const person = directions.resolve('schema:Person', 'wdt:P725', 'inverse');
  const character = directions.resolve('wd:Q95074', 'schema:character', 'inverse');
  expect(person.state).toBe('admitted');
  expect(person.state === 'admitted' && person.property).toBe('wdt:P725');
  expect(person.state === 'admitted' && person.release).toBe(bundledDigest);
  expect(character.state === 'admitted' && character.property).toBe('schema:character');
  expect(directions.resolve('schema:Person', 'rezics:voiceActorOf', 'inverse')).toMatchObject({
    state: 'admitted',
    property: 'wdt:P725',
    direction: 'inverse',
  });
  expect(directions.resolve('wd:Q95074', 'wdt:P453', 'inverse')).toMatchObject({
    state: 'unsupported',
    reason: 'ambiguous-inverse',
  });
  expect(
    createReleasedRelationDirectionResolver(bundledRelease, 'sha256:stale').resolve(
      'schema:Person',
      'wdt:P725',
      'inverse',
    ),
  ).toMatchObject({ state: 'unavailable', reason: 'stale-release' });

  const role = await create('skos:Concept', 'Narration');
  const actor = await create('schema:Person', 'Voice actor');
  const characterSubject = await create('wd:Q95074', 'The traveller');
  const contributor = await create('schema:SoftwareApplication', 'Map viewer', {
    'schema:contributor': [
      statement('schema:contributor', actor.id),
      statement('schema:contributor', actor.id, [statement('wdt:P3831', role.id)]),
    ],
  });
  const contributions = await call('GET', `/v1/subjects/${actor.id}/links?property=schema%3Acontributor`);
  expect(contributions.response.status).toBe(200);
  expect(contributions.body.links.map((item: any) => item.subject)).toEqual([contributor.id, contributor.id]);
  expect(contributions.body.links.map((item: any) => item.creditSlot)).toEqual(
    expect.arrayContaining([
      { property: 'schema:contributor', target: actor.id },
      { property: 'schema:contributor', target: actor.id, key: role.id },
    ]),
  );
  const works: { id: string }[] = [];
  for (const [index, language] of ['en', 'ja'].entries()) {
    const credited = `Credit ${index + 1}`;
    const work = await create('schema:Movie', `Work ${index + 1}`, {
      'schema:inLanguage': [statement('schema:inLanguage', language)],
      'schema:character': [
        statement('schema:character', characterSubject.id, [
          statement('wdt:P3831', role.id),
          statement('wdt:P1932', credited),
          statement('rezics:spoilerLevel', { amount: '+2', unit: '1' }),
        ]),
      ],
      'wdt:P161': [
        statement('wdt:P161', actor.id, [
          statement('wdt:P453', characterSubject.id),
          statement('schema:inLanguage', language),
        ]),
      ],
      'wdt:P725': [
        statement('wdt:P725', actor.id, [
          statement('wdt:P3831', role.id),
          statement('wdt:P1932', credited),
          statement('wdt:P453', characterSubject.id),
        ]),
      ],
    });
    works.push(work);
  }

  // Only the unfiltered actor membership owns the Character repair address.
  // Role-filtered copies cannot each cause a second inverse withdrawal.
  const castCopies = await admin.query(
    `SELECT property, target_subject_id::text AS target, filter_value::text AS filter, character_target::text AS character
     FROM semantic.outbound_link
     WHERE route=$1 AND subject_id=$2 AND context_id=$3 AND property IN ('wdt:P161','wdt:P725') AND present`,
    [routeOf(works[0]!.id), works[0]!.id, GLOBAL_CONTEXT],
  );
  for (const property of ['wdt:P161', 'wdt:P725']) {
    const copies = castCopies.rows.filter((row) => row.property === property);
    expect(copies.every((row) => row.target === actor.id)).toBe(true);
    expect(copies.filter((row) => row.character !== null)).toEqual([
      { property, target: actor.id, filter: '00000000-0000-0000-0000-000000000000', character: characterSubject.id },
    ]);
  }

  const appearances = await call('GET', `/v1/subjects/${characterSubject.id}/links?property=schema%3Acharacter`);
  expect(appearances.response.status).toBe(200);
  expect(appearances.body.links.map((link: any) => link.subject).sort()).toEqual(works.map(({ id }) => id).sort());
  expect(appearances.body.links.every((link: any) => link.property === 'schema:character')).toBe(true);
  for (const link of appearances.body.links) {
    const assertion = link.assertion;
    expect(assertion.property.id).toBe('schema:character');
    expect(assertion.qualifiers.map((item: any) => item.property.id)).toEqual([
      'wdt:P3831',
      'wdt:P1932',
      'rezics:spoilerLevel',
    ]);
  }

  const unqualifiedCharacterLookup = await call(
    'GET',
    `/v1/subjects/${characterSubject.id}/links?property=wdt%3AP725&filter=${characterSubject.id}`,
  );
  expect(unqualifiedCharacterLookup.response.status).toBe(400);
  const wrongQualifier = await call(
    'GET',
    `/v1/subjects/${characterSubject.id}/links?property=wdt%3AP725&filter=${characterSubject.id}&qualifier=wdt%3AP3831`,
  );
  expect(wrongQualifier.response.status).toBe(400);
  const oversizedQualifiedPage = await call(
    'GET',
    `/v1/subjects/${characterSubject.id}/links?property=wdt%3AP725&filter=${characterSubject.id}&qualifier=wdt%3AP453&limit=21`,
  );
  expect(oversizedQualifiedPage.response.status).toBe(400);
  const cast = await call(
    'GET',
    `/v1/subjects/${characterSubject.id}/links?property=wdt%3AP161&filter=${characterSubject.id}&qualifier=wdt%3AP453`,
  );
  expect(cast.response.status).toBe(200);
  expect(cast.body.links.map((link: any) => link.subject).sort()).toEqual(works.map(({ id }) => id).sort());
  for (const link of cast.body.links) {
    expect(link.creditSlot).toEqual({ property: 'wdt:P161', target: actor.id, key: characterSubject.id });
    expect(link.assertion.qualifiers).toContainEqual(
      expect.objectContaining({ property: { id: 'schema:inLanguage', data_type: 'string' } }),
    );
  }
  const voice = await call(
    'GET',
    `/v1/subjects/${characterSubject.id}/links?property=wdt%3AP725&filter=${characterSubject.id}&qualifier=wdt%3AP453`,
  );
  expect(voice.response.status).toBe(200);
  expect(voice.body.links.map((link: any) => link.subject).sort()).toEqual(works.map(({ id }) => id).sort());
  for (const link of voice.body.links) {
    expect(link.assertion.property.id).toBe('wdt:P725');
    expect(link.assertion.value).toEqual({ type: 'value', content: actor.id });
    expect(link.assertion.qualifiers).toContainEqual({
      property: { id: 'wdt:P453', data_type: 'wikibase-item' },
      value: { type: 'value', content: characterSubject.id },
    });
    expect(link.creditSlot).toEqual({ property: 'wdt:P725', target: actor.id, key: characterSubject.id });
    expect(link.related[actor.id].label.value).toBe('Voice actor');
  }

  const first = await call('GET', `/v1/subjects/${actor.id}/links?property=wdt%3AP725&limit=1`);
  expect(first.response.status).toBe(200);
  expect(first.body.links).toHaveLength(1);
  expect(first.body.links[0].property).toBe('wdt:P725');
  expect(first.body.links[0].assertion.qualifiers.map((item: any) => item.property.id)).toEqual([
    'wdt:P3831',
    'wdt:P1932',
    'wdt:P453',
  ]);
  expect(first.body.links[0].assertion.rezics.release).toBe(bundledDigest);
  expect(first.body.next).toBeString();
  const second = await call(
    'GET',
    `/v1/subjects/${actor.id}/links?property=wdt%3AP725&limit=1&cursor=${encodeURIComponent(first.body.next)}`,
  );
  expect(second.response.status).toBe(200);
  expect(second.body.links).toHaveLength(1);
  expect(new Set([first.body.links[0].subject, second.body.links[0].subject])).toEqual(
    new Set(works.map(({ id }) => id)),
  );
});

test('qualified and plain credits retain separate original assertions, citations, revision and exact slot', async () => {
  const actor = await create('schema:Person', 'Inspection actor');
  const character = await create('wd:Q95074', 'Inspection character');
  const cited = {
    ...statement('wdt:P725', actor.id, [statement('wdt:P453', character.id)]),
    references: [{ parts: [statement('schema:url', 'https://example.org/original-credit')] }],
  };
  const work = await create('schema:Movie', 'Two original credits', {
    'wdt:P725': [cited, statement('wdt:P725', actor.id)],
  });
  const page = await call('GET', `/v1/subjects/${actor.id}/links?property=wdt%3AP725`);
  expect(page.response.status).toBe(200);
  expect(page.body.links).toHaveLength(2);
  expect(new Set(page.body.links.map((row: any) => row.subject))).toEqual(new Set([work.id]));
  expect(new Set(page.body.links.map((row: any) => row.statement)).size).toBe(2);
  for (const row of page.body.links) {
    const original = work.statements['wdt:P725']!.find((entry) => entry.id === row.statement)!;
    expect(row.assertion).toEqual(original);
    expect(row.creditSlot).toEqual({
      property: 'wdt:P725',
      target: actor.id,
      ...(original.qualifiers.length ? { key: character.id } : {}),
    });
    const detail = await call('GET', `/v1/subjects/${work.id}/revisions/${original.rezics.revision}`);
    expect(detail.response.status).toBe(200);
    expect(detail.body.subject).toBe(work.id);
    expect(detail.body.revision.revision).toBe(original.rezics.revision);
  }
  const assertion = page.body.links.find((row: any) => row.assertion.references.length)!.assertion;
  const concealed = {
    ...assertion,
    references: [
      {
        parts: [
          { property: { id: 'wdt:P248', data_type: 'wikibase-item' }, value: { type: 'value', content: character.id } },
        ],
      },
    ],
  };
  const disclosed = disclosedRelationStatement(concealed, new Map([[actor.id, page.body.links[0].related[actor.id]]]));
  expect(disclosed?.references).toEqual([]);
});

test('holder visibility resumes a split credit after a full page of withdrawals and an interrupted receiver', async () => {
  const actor = await create('schema:Person', 'Visibility actor');
  const character = await create('wd:Q95074', 'Visibility character');
  const role = await create('skos:Concept', 'Visibility role');
  const work = await create('schema:Movie', 'Split credit', {
    'wdt:P725': [
      statement('wdt:P725', actor.id, [statement('wdt:P453', character.id), statement('wdt:P3831', role.id)]),
    ],
  });
  const route = routeOf(work.id)!;
  const partition = partitionOf(route);
  const projection = linkProjection(pool);
  const nil = '00000000-0000-0000-0000-000000000000';
  for (const action of ['moderation:hide', 'moderation:takedown'])
    await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);

  // Already retired at the hide cut. The cast base is raw key 200 and its role is 201.
  await admin.query(
    `INSERT INTO semantic.outbound_link
       (route,subject_id,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
        relation,source_revision,source_security_revision,value,present,recorded_transaction_id)
     SELECT $1,$2,'schema:character',$3,'1',$3,statement,$4,true,1,1,'novalue',false,$5
     FROM unnest($6::uuid[]) AS missing(statement)`,
    [route, work.id, nil, newId(route), randomUUID(), Array.from({ length: 199 }, () => newId(route))],
  );

  async function expectCopies(base: boolean, inverse: boolean, filtered: boolean) {
    const forward = await admin.query(
      `SELECT l.filter_value,l.present,l.character_target,n.value::integer AS total
       FROM semantic.outbound_link l LEFT JOIN semantic.outbound_link_count n USING(route,subject_id,property,filter_value)
       WHERE l.route=$1 AND l.subject_id=$2 AND l.property='wdt:P725' ORDER BY l.filter_value`,
      [route, work.id],
    );
    expect(forward.rows).toEqual([
      { filter_value: nil, present: base, character_target: character.id, total: Number(base) },
      { filter_value: role.id, present: filtered, character_target: null, total: Number(filtered) },
    ]);
    const backward = await admin.query(
      `SELECT l.subject_id,l.filter_value,l.present,n.value::integer AS total
       FROM semantic.inbound_link l LEFT JOIN semantic.inbound_link_count n USING(route,subject_id,property,filter_value)
       WHERE l.source_subject_id=$1 AND l.property='wdt:P725'`,
      [work.id],
    );
    expect(backward.rows).toHaveLength(3);
    expect(backward.rows).toEqual(
      expect.arrayContaining([
        { subject_id: actor.id, filter_value: nil, present: inverse, total: Number(inverse) },
        { subject_id: character.id, filter_value: character.id, present: inverse, total: Number(inverse) },
        { subject_id: actor.id, filter_value: role.id, present: filtered, total: Number(filtered) },
      ]),
    );
  }

  await expectCopies(true, true, true);
  for (const action of ['hide', 'restore']) {
    const visible = action === 'restore';
    const result = await call('POST', `/v1/subjects/${work.id}:${action}`, { reason: 'Credit visibility' });
    expect(result.response.status, JSON.stringify(result.body)).toBe(200);
    await projection.run(partition);
    await expectCopies(!visible, !visible, !visible);
    const stop = visible ? /INSERT INTO semantic\.inbound_link\b/i : /INSERT INTO semantic\.outbound_link\b/i;
    const interrupted = withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _values, dispatch) {
          if (stop.test(sql)) throw new Error('Interrupted second mirror');
          return dispatch();
        },
      },
      () => projection.run(partition),
    );
    await expect(interrupted).rejects.toThrow('Interrupted second mirror');
    await expectCopies(true, false, !visible);
    await projection.run(partition);
    await expectCopies(visible, visible, !visible);
    await projection.run(partition);
    await expectCopies(visible, visible, visible);
  }
}, 30_000);
