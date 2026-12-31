import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import readFenceKeys from '../../src/content/read-source-fence-keys.sql';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { currentRelationStatements } from '../../src/semantic/links.ts';
import { readNextRelationPublication } from '../../src/semantic/relation-publication.ts';
import { createDeletionFixture } from './support/deletion-fixture.ts';

const f = await createDeletionFixture();
beforeAll(async () => {
  await f.setup();
  f.actions.push('subject:batch_write');
  await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'subject:batch_write');
});
afterAll(f.close);

async function create(type: string, label: string, statements = {}) {
  const response = await f.call('POST', '/v1/subjects', 'owner', { type, labels: { en: label }, statements });
  f.status(response, 201);
  return response.body.subject.id as string;
}

async function batch(command: object, status: number) {
  const response = await f.call('POST', '/v1/subjects:batchWrite', 'owner', { commands: [command] });
  f.status(response, 200);
  const result = response.body.results[0];
  expect(result.status, JSON.stringify(result)).toBe(status);
  return result.value;
}

test('a sourced chapter tag loses only its own matches, mirrors and suppressions on retraction', async () => {
  const subject = await create('schema:Chapter', 'Crossing');
  const route = routeOf(subject)!;
  const partition = partitionOf(route);
  const property = 'schema:keywords';
  const target = await create('skos:Concept', 'River');
  const edition = await create('bf:Instance', 'Crossings', { 'rezics:chapter': [f.snak('rezics:chapter', subject)] });
  const statement = f.cited(property, target);
  const tupleHome = (id: string) => partitionOf(tupleRoute(f.routeKey, 'openlibrary', id));
  async function proposal(avoidHome?: number) {
    let externalId = randomUUID();
    for (let n = 0; n < 64 && tupleHome(externalId) === avoidHome; n++) externalId = randomUUID();
    expect(tupleHome(externalId)).not.toBe(avoidHome);
    const source = {
      source: 'openlibrary',
      external_id: externalId,
      record_revision: '1',
      digest: 'a'.repeat(64),
      converter_revision: 'review@1',
      field_group: 'facts',
    };
    const value = await batch({ op: 'propose', key: randomUUID(), source, subject, statement }, 201);
    const candidate = value.candidate as string;
    await f.accept({ subject, candidate });
    return { op: 'retract', key: randomUUID(), source, subject, candidate, references: statement.references };
  }
  async function select(context: string, candidates: string[], head: number | null = null) {
    const persona = context === GLOBAL_CONTEXT ? 'editor' : 'owner';
    const response = await f.call('POST', `/v1/subjects/${subject}:adopt`, persona, {
      context,
      property,
      target,
      mode: candidates.length ? 'replace' : 'suppress',
      expected_head: head,
      selection: candidates.map((candidate) => ({ candidate, rank: 'normal' })),
    });
    f.status(response, 200);
    return response.body.adoption.head as number;
  }
  async function context(label: string) {
    const response = await f.call('POST', '/v1/contexts', 'owner', { labels: { en: label } });
    f.status(response, 201);
    return response.body.context.id as string;
  }
  async function discover(context: string, method: 'search' | 'facets' = 'search') {
    const response = await f.call('POST', `/v1/subjects/${edition}/chapters:${method}`, 'owner', {
      context,
      languages: ['en'],
      scope: { kind: 'catalogue' },
      spoilerThreshold: 0,
      ...(method === 'search' ? { filter: { statement: { property, in: [target] } } } : { facets: [{ property }] }),
    });
    f.status(response, 200);
    return method === 'search' ? response.body.items : response.body.facets[0].items;
  }
  async function mirrors(expected: [string, string, boolean][], total: number) {
    const { rows } = await f.admin.query(
      `SELECT 'out' AS side, context_id, statement_id, suppressed
         FROM semantic.outbound_link WHERE route=$1 AND subject_id=$2 AND property=$3 AND target_subject_id=$4 AND present
       UNION ALL
       SELECT 'in', context_id, statement_id, suppressed
         FROM semantic.inbound_link WHERE route=$5 AND subject_id=$4 AND property=$3 AND source_subject_id=$2 AND present`,
      [route, subject, property, target, routeOf(target)],
    );
    for (const side of ['out', 'in']) {
      const values = rows.filter((r) => r.side === side).map((r) => [r.context_id, r.statement_id, r.suppressed]);
      expect(values.sort()).toEqual(expected.toSorted());
    }
    const counts = await f.admin.query(
      `SELECT value::integer FROM semantic.outbound_link_count WHERE route=$1 AND subject_id=$2 AND property=$3
       UNION ALL
       SELECT value::integer FROM semantic.inbound_link_count WHERE route=$4 AND subject_id=$5 AND property=$3`,
      [route, subject, property, routeOf(target), target],
    );
    expect(counts.rows).toEqual([{ value: total }, { value: total }]);
  }

  const global = await proposal();
  const other = await proposal();
  const head = await select(GLOBAL_CONTEXT, [global.candidate]);
  const hidden = await context('Suppress this tag');
  const local = await context('Different source');
  await select(hidden, []);
  const localHead = await select(local, [other.candidate]);
  await f.caughtUp(edition);
  await f.caughtUp(subject);
  await mirrors(
    [
      [GLOBAL_CONTEXT, global.candidate, false],
      [hidden, global.candidate, true],
      [local, global.candidate, true],
      [local, other.candidate, false],
    ],
    1,
  );
  expect(await discover(GLOBAL_CONTEXT)).toMatchObject([{ chapter: { id: subject }, matched: { tags: [target] } }]);

  // Reuse the locator before any relay runs. There is no consent row for a sourced keyword.
  const close = (ids = [global.candidate]) =>
    currentRelationStatements(
      f.pool,
      ids.map((statement) => ({ subject, property, statement })),
      GLOBAL_CONTEXT,
      f.routeKey,
      Date.now() + 5000,
      { route, subject, property, inbound: false },
    );
  expect((await close()).size).toBe(1);
  const receipt = await batch(global, 200);
  expect(await batch(global, 200)).toEqual(receipt);
  expect((await close()).size).toBe(0);
  // The Global acceptance remains historical evidence, including for a community
  // inheriting that verdict. Its retracted candidate cannot replace the local source.
  const stale = await f.call('POST', '/v1/subjects/' + subject + ':adopt', 'owner', {
    context: local,
    property,
    target,
    mode: 'replace',
    expected_head: localHead,
    selection: [{ candidate: global.candidate, rank: 'normal' }],
  });
  f.status(stale, 409);
  expect(stale.body.code).toBe('conflict');
  // A new citation advances history without scheduling another withdrawal.
  const citedAgain = await batch({ ...global, key: randomUUID() }, 200);
  expect(citedAgain.revision).toBe(receipt.revision + 1);
  const work = await f.admin.query(
    `SELECT origin_input FROM semantic.relation_publication
     WHERE partition_no=$1 AND phase <> 'complete' ORDER BY origin_epoch, origin_position LIMIT 2`,
    [partition],
  );
  expect(work.rows).toMatchObject([
    {
      origin_input: {
        subject,
        revision: receipt.revision,
        changes: [{ property, target, statement: global.candidate, present: false }],
      },
    },
  ]);
  await f.caughtUp(subject);
  await mirrors([[local, other.candidate, false]], 0);
  expect(await discover(GLOBAL_CONTEXT)).toEqual([]);
  expect(await discover(GLOBAL_CONTEXT, 'facets')).toEqual([]);
  expect(await discover(local)).toMatchObject([{ matched: { tags: [target] } }]);

  // A local-only selection needs removal even with an unchanged Global Page.
  await batch(other, 200);
  await f.caughtUp(subject);
  await mirrors([], 0);
  expect(await discover(local)).toEqual([]);

  // Only one of the two assertions in this undelivered Global adoption is withdrawn.
  const pending = await proposal();
  const surviving = await proposal(tupleHome(pending.source.external_id));
  const pair = [pending.candidate, surviving.candidate];
  await select(GLOBAL_CONTEXT, pair, head);
  expect(await readNextRelationPublication(f.admin, partition)).toBeTruthy();
  let probes = 0;
  const live = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _values, dispatch) {
        if (sql === readFenceKeys.sql) probes++;
        return dispatch();
      },
    },
    () => close(pair),
  );
  expect(new Set(live.keys())).toEqual(new Set(pair.map((id) => `${subject}/${id}`)));
  expect(probes).toBe(1);
  await batch(pending, 200);
  expect([...(await close(pair)).keys()]).toEqual([`${subject}/${surviving.candidate}`]);
  await f.caughtUp(subject);
  expect(await readNextRelationPublication(f.admin, partition)).toBeNull();
  await mirrors(
    [
      [GLOBAL_CONTEXT, surviving.candidate, false],
      [hidden, surviving.candidate, true],
      [local, surviving.candidate, true],
    ],
    1,
  );
  expect(await discover(GLOBAL_CONTEXT, 'facets')).toMatchObject([{ id: target }]);
});
