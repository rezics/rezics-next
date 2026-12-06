import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import '../support/native-history-composition.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { IdempotencyConflictError } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { accessCommandAuthorization, actorOf } from '../../src/request/access.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { itemFacts, relationSlotId, resolveItem as resolve, SubjectInputError } from '../../src/semantic/item.ts';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { DataType } from '@rezics/definitions';
import { fromPlainText } from '@rezics/document';
import { rejectContent } from '../../src/semantic/rules.ts';
import { labelOrderKey } from '../../src/semantic/link-keys.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { readLinkTargetNames } from '../../src/semantic/public-subject-facts.ts';
import { slotId } from '../../src/semantic/slots.ts';
import {
  createSubject,
  readLabels,
  readSubject,
  SubjectAccessDeniedError,
  subjectTarget,
} from '../../src/semantic/subject.ts';
import { createRealAccess } from './real-access.ts';
import { observeSql } from '../content/support/sql-observer.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const projection = linkProjection(pool);
afterAll(async () => {
  await pool.end();
  await admin.end();
});

const routeKey = new Uint8Array(32).fill(7);
const accountId = newId(0xbeef);
const action = 'subject:create';
const globalContext = { route: 0, id: GLOBAL_CONTEXT };
const realAccess = await createRealAccess(admin, { writer: accountId }, [action]);
const access = realAccess.access({ actions: new Map([[action, { anonymous: false }]]) });
const allow = async () => true;
const digest = (text: string) => createHash('sha256').update(text).digest();
const UUID_V8 = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const soseki = newId(0x1234);
const source = {
  property: { id: 'schema:url' },
  value: { type: 'value', content: 'https://www.aozora.gr.jp/cards/000148/card773.html' },
};
const book = {
  type: 'bf:Instance',
  labels: { en: 'Kokoro', ja: 'こゝろ' },
  descriptions: { en: 'novel by Natsume Sōseki' },
  aliases: { ja: ['心', 'こころ', 'こころ文庫'] },
  statements: {
    'schema:translator': [
      {
        property: { id: 'schema:translator' },
        value: { type: 'value', content: soseki },
        references: [{ parts: [source] }],
      },
      { property: { id: 'schema:translator' }, value: { type: 'somevalue' } },
    ],
    'schema:datePublished': [
      {
        property: { id: 'schema:datePublished' },
        value: {
          type: 'value',
          content: {
            time: '+1914-09-20T00:00:00Z',
            precision: 11,
            calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
          },
        },
      },
    ],
    'schema:inLanguage': [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } }],
    'schema:url': [{ property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/kokoro' } }],
  },
};
async function partitionPosition(partition: number): Promise<bigint> {
  const { rows } = await admin.query('SELECT position FROM core.partition WHERE partition_no = $1', [partition]);
  return BigInt(rows[0].position);
}
async function create(
  item: unknown,
  key: string = randomUUID(),
  options: { digest?: Uint8Array; authorize?: () => Promise<boolean> } = {},
  target = subjectTarget(routeKey, accountId, key),
) {
  const context = { pool, deadline: Date.now() + 20_000 };
  const actor = await actorOf(
    access,
    new Request('https://kernel.test', { headers: { authorization: `Bearer ${realAccess.bearer('writer')}` } }),
    context,
  );
  if (actor.kind !== 'account') throw new Error('The Subject fixture writer must authenticate as an account');
  const gate = options.authorize;
  const writeAccess = gate
    ? deriveAccess(access, {
        async authorize(...args) {
          return (await access.authorize(...args)) && (await gate());
        },
      })
    : access;
  return createSubject(pool, {
    actor,
    target,
    idempotencyKey: key,
    digest: options.digest ?? digest(JSON.stringify(item)),
    item,
    release: { digest: bundledDigest, release: bundledRelease },
    authorization: await accessCommandAuthorization(
      writeAccess,
      actor,
      action,
      globalContext,
      context,
      () => new SubjectAccessDeniedError(),
    ),
    deadline: context.deadline,
  });
}

async function catchUpLinks(partition: number): Promise<void> {
  for (let step = 0; step < 200; step++) {
    const result = await projection.run(partition);
    if (result.status === 'busy') {
      await new Promise((resolve) => setTimeout(resolve, 5));
      continue;
    }
    if (result.envelopes === 0) return;
  }
  throw new Error('Semantic link projection did not catch up');
}

beforeAll(async () => {
  await bootstrapRelease(pool, bundledRelease);
  await realAccess.grant(globalContext, 'writer', action);
  await create(
    { type: 'schema:Person', labels: { en: 'Natsume Sōseki' } },
    `seed-${soseki}`,
    { digest: digest(soseki) },
    { route: routeOf(soseki)!, id: soseki },
  );
});

test('a created book is anchored by its idempotency key and reads back as a Wikibase item', async () => {
  const key = randomUUID();
  const created = await create(book, key);
  const route = anchorRoute(routeKey, `${accountId}\nsubject.create\n${key}`);
  const { subject } = created;
  expect(routeOf(subject.id)).toBe(route);
  expect(created.component).toEqual({
    partition: partitionOf(route),
    epoch: 1,
    position: await partitionPosition(partitionOf(route)),
  });
  expect(created.replayed).toBe(false);
  const dataTypes = Object.fromEntries(
    Object.entries(bundledRelease.properties).map(([id, property]) => [id, property.datatype]),
  ) as Record<string, DataType>;
  const facts = itemFacts(subject.id, book, 'bf:Instance', bundledRelease);
  const relationCounts = Object.fromEntries(
    bundledRelease.types['bf:Instance']!.properties.filter((property) => {
      const group = bundledRelease.properties[property]?.relation?.group;
      return group !== undefined && group !== 'classification';
    }).map((property) => [
      property,
      facts.filter((fact) => fact.kind === 'statement' && fact.operation === 'assert' && fact.property === property)
        .length,
    ]),
  );
  const reconstructed = resolve(subject.id, facts, 'bf:Instance', dataTypes, {
    revision: 1,
    release: bundledDigest,
    context: GLOBAL_CONTEXT,
    relationCounts,
  });
  expect(reconstructed.relationCounts).toEqual(relationCounts);
  expect(subject).toEqual(
    resolve(subject.id, facts, 'bf:Instance', dataTypes, {
      revision: 1,
      release: bundledDigest,
      context: GLOBAL_CONTEXT,
      relationCounts: {},
    }),
  );
  expect(subject.labels).toEqual(book.labels);
  const statements = Object.values(subject.statements).flat();
  expect(statements).toHaveLength(5);
  for (const entry of statements) expect(routeOf(entry.id)).toBe(route);
  await catchUpLinks(partitionOf(route)!);
  expect(await readSubject(pool, subject.id, allow, undefined, routeKey)).toEqual({
    subject,
    account: null,
    summary: {
      id: subject.id,
      type: 'bf:Instance',
      types: ['bf:Instance', ...bundledRelease.types['bf:Instance']!.bases],
      label: { value: 'こゝろ', language: 'ja' },
      creativeWork: true,
      cover: null,
    },
    component: { ...created.component, position: await partitionPosition(partitionOf(route)!) },
  });
});

test('each value is one compact fact row in its slot log, written under the command write basis', async () => {
  const { subject, component } = await create(book);
  const translatorStatement = subject.statements['schema:translator']!.find(
    (statement) => statement.value.type === 'value' && statement.value.content === soseki,
  )!;
  const unresolvedTranslator = subject.statements['schema:translator']!.find(
    (statement) => statement.value.type === 'somevalue',
  )!;
  const route = routeOf(subject.id)!;
  const { rows: key } = await admin.query(
    `SELECT array_agg(a.attname ORDER BY k.ordinality)::text[] AS columns
     FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ordinality)
     JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
     WHERE i.indrelid = 'semantic.fact'::regclass AND i.indisprimary`,
  );
  expect(key[0].columns).toEqual(['route', 'subject_id', 'slot_id', 'log_seq']);
  const { rows: facts } = await admin.query(
    `SELECT slot_id, array_agg(log_seq ORDER BY log_seq) AS seqs, array_agg(DISTINCT recorded_transaction_id) AS transactions
     FROM semantic.fact WHERE route = $1 AND subject_id = $2 GROUP BY slot_id`,
    [route, subject.id],
  );
  // Two labels, one description, the two Japanese aliases and six statements, in nine slots: the resolved translator has its own relation slot.
  expect(facts.map((slot) => slot.seqs.length).reduce((a: number, b: number) => a + b, 0)).toBe(11);
  expect(facts).toHaveLength(9);
  const slotIds = facts.map((slot) => slot.slot_id);
  expect(slotIds).toContain(relationSlotId(subject.id, 'schema:translator', soseki));
  expect(slotIds).toContain(slotId(subject.id, 'schema:translator'));
  for (const slot of facts) {
    expect(slot.slot_id).toMatch(UUID_V8);
    expect(routeOf(slot.slot_id)).toBe(route);
    expect(slot.seqs).toEqual(slot.seqs.map((_: number, index: number) => index + 1));
  }
  const transactions = new Set(facts.flatMap((slot) => slot.transactions));
  expect(transactions.size).toBe(1);
  const { rows: basis } = await admin.query(
    'SELECT transaction_id, actor_account_id, client_id, requested_by FROM editorial.write_basis WHERE partition_no = $1 AND position = $2',
    [component.partition, String(component.position)],
  );
  expect(basis).toEqual([
    { transaction_id: [...transactions][0], actor_account_id: accountId, client_id: 'web', requested_by: null },
  ]);
  const { rows: subjects } = await admin.query(
    'SELECT type, recorded_transaction_id FROM semantic.subject WHERE route = $1 AND subject_id = $2',
    [route, subject.id],
  );
  expect(subjects).toEqual([{ type: 'bf:Instance', recorded_transaction_id: [...transactions][0] }]);
  const { rows: events } = await admin.query(
    'SELECT event_count, type, subject, data FROM core.outbox WHERE partition_no = $1 AND position = $2 ORDER BY event_seq',
    [component.partition, String(component.position)],
  );
  expect(events).toEqual([
    { event_count: 3, type: 'com.rezics.subject.created.v1', subject: subject.id, data: { id: subject.id } },
    {
      event_count: 3,
      type: 'com.rezics.semantic.links.changed.v1',
      subject: subject.id,
      data: {
        subject: subject.id,
        revision: 1,
        security_revision: 0,
        changes: [
          {
            property: 'schema:translator',
            statement: translatorStatement.id,
            target: soseki,
            present: true,
            project_outbound: true,
            relation: true,
            slot_id: relationSlotId(subject.id, 'schema:translator', soseki),
            external: null,
            value: 'value',
            outbound_order: 'position',
            outbound_order_key: '1',
            source_type: 'bf:Instance',
            order_key: '1',
            filter_value: '00000000-0000-0000-0000-000000000000',
          },
          {
            property: 'schema:translator',
            statement: unresolvedTranslator.id,
            target: null,
            present: true,
            project_outbound: true,
            relation: true,
            slot_id: slotId(subject.id, 'schema:translator'),
            external: null,
            value: 'somevalue',
            outbound_order: 'position',
            outbound_order_key: '1',
            source_type: 'bf:Instance',
            order_key: '1',
            filter_value: '00000000-0000-0000-0000-000000000000',
          },
        ].toSorted((left, right) => (left.statement < right.statement ? -1 : left.statement > right.statement ? 1 : 0)),
      },
    },
    {
      event_count: 3,
      type: 'com.rezics.semantic.subject_page.dependencies_changed.v1',
      subject: subject.id,
      data: {
        deltas: [
          expect.objectContaining({
            component: { kind: 'relation', key: translatorStatement.id },
            owner: { kind: 'subject', key: soseki, route: routeOf(soseki) },
            subject: { id: subject.id, route },
            present: true,
          }),
        ],
      },
    },
  ]);
});

test('a retried create returns the same subject and a changed request under the same key is refused', async () => {
  const key = randomUUID();
  const first = await create(book, key);
  const before = await partitionPosition(first.component.partition);
  const again = await create(book, key);
  expect(again).toEqual({ ...first, replayed: true });
  const changed = { ...book, labels: { en: 'Kokoro (1914)' } };
  expect(await create(changed, key).catch((error: unknown) => error)).toBeInstanceOf(IdempotencyConflictError);
  expect(await partitionPosition(first.component.partition)).toBe(before);
});

test('invalid input is refused before anything is written', async () => {
  const key = randomUUID();
  const partition = partitionOf(anchorRoute(routeKey, `${accountId}\nsubject.create\n${key}`));
  const before = await partitionPosition(partition);
  let checks = 0;
  const error = await create(
    { type: 'bf:Instance', labels: { en: 'x' }, statements: { 'schema:notInRelease': [] } },
    key,
    {
      authorize: async () => {
        checks++;
        return true;
      },
    },
  ).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(SubjectInputError);
  expect((error as SubjectInputError).violations).toEqual([
    { pointer: '/statements/schema:notInRelease', code: 'unsupported' },
  ]);
  expect(checks).toBe(0);
  expect(await partitionPosition(partition)).toBe(before);
  expect(await create(book, key)).toMatchObject({ replayed: false });
});

test('a denied create writes nothing, so the same key may be used once it is allowed', async () => {
  const key = randomUUID();
  const partition = partitionOf(anchorRoute(routeKey, `${accountId}\nsubject.create\n${key}`));
  const before = await partitionPosition(partition);
  let checks = 0;
  const deny = async () => {
    checks++;
    return false;
  };
  expect(await create(book, key, { authorize: deny }).catch((error: unknown) => error)).toBeInstanceOf(
    SubjectAccessDeniedError,
  );
  expect(checks).toBe(1);
  expect(await partitionPosition(partition)).toBe(before);
  const allowed = await create(book, key);
  expect(allowed.replayed).toBe(false);
});

test('labels of referenced subjects are read in their own partitions', async () => {
  const created = await Promise.all(
    [{ en: 'Natsume Sōseki', ja: '夏目漱石' }, { en: 'novel' }, { ja: '短編小説' }].map((labels) =>
      create({ type: 'schema:Person', labels }),
    ),
  );
  const ids = created.map((entry) => entry.subject.id);
  const labels = await readLabels(pool, [...ids, ids[0]!, newId(0x0042), 'not-an-id']);
  expect(labels).toEqual(
    new Map([
      [ids[0]!, { en: 'Natsume Sōseki', ja: '夏目漱石' }],
      [ids[1]!, { en: 'novel' }],
      [ids[2]!, { ja: '短編小説' }],
    ]),
  );
});

test('a Book keyword projection keeps the visible target type and name ordering', async () => {
  const labels = { en: 'Night trains', ja: '夜行列車' };
  const concept = await create({ type: 'skos:Concept', labels });
  const hidden = await create({ type: 'skos:Concept', labels: { en: 'Hidden tag' } });
  await admin.query(
    "UPDATE semantic.subject SET visibility='hidden', security_revision=security_revision+1 WHERE (route, subject_id)=($1,$2)",
    [routeOf(hidden.subject.id), hidden.subject.id],
  );
  const target = concept.subject.id;
  expect(await readLinkTargetNames(pool, [target, newId(73), hidden.subject.id, target])).toEqual(
    new Map([[target, { type: 'skos:Concept', labels }]]),
  );

  const created = await create({
    type: 'schema:Book',
    labels: { en: 'The Midnight Express' },
    statements: {
      'schema:keywords': [{ property: { id: 'schema:keywords' }, value: { type: 'value', content: target } }],
    },
  });
  const holder = created.subject.id;
  const route = routeOf(holder)!;
  const observer = observeSql(pool);
  try {
    await catchUpLinks(partitionOf(route));
    const roleReads = observer.records.flatMap(({ statement, parameters, connectionId }, index) =>
      statement.includes('FROM semantic.candidate c JOIN semantic.erasure_locator l') && parameters[2] === holder
        ? [{ index, connectionId, candidate: parameters[3] }]
        : [],
    );
    expect(roleReads).toHaveLength(2);
    expect(roleReads[0]?.candidate).toBe(roleReads[1]?.candidate);
    for (const { index, connectionId } of roleReads) {
      const next = observer.records.slice(index + 1).find((entry) => entry.connectionId === connectionId);
      expect(next?.statement).toBe('BEGIN ISOLATION LEVEL SERIALIZABLE');
    }
    expect(
      observer.records.slice(roleReads[0]!.index, roleReads[1]!.index).some(({ statement }) => statement === 'COMMIT'),
    ).toBe(true);
  } finally {
    await observer.close();
  }
  const projected = await admin.query(
    `SELECT target_subject_id, target_type, order_key FROM semantic.outbound_link
     WHERE (route, subject_id)=($1,$2) AND property='schema:keywords' AND present`,
    [route, holder],
  );
  expect(projected.rows).toEqual([
    { target_subject_id: target, target_type: 'skos:Concept', order_key: labelOrderKey(labels) },
  ]);
});

test('an unknown or malformed id reads as nothing', async () => {
  expect(await readSubject(pool, newId(0x0042), allow, undefined, routeKey)).toBeNull();
  expect(await readSubject(pool, 'not-an-id', allow, undefined, routeKey)).toBeNull();
  expect(await readSubject(pool, randomUUID(), allow, undefined, routeKey)).toBeNull();
});

test('subject creation accepts authored documents and rejects media in statements, qualifiers and references', () => {
  for (const property of ['schema:abstract', 'schema:image']) {
    const release = structuredClone(bundledRelease);
    release.properties['schema:author']!.qualifiers.push(property);
    const content =
      property === 'schema:abstract'
        ? { document: fromPlainText('An editor summary.'), licence: 'CC-BY-4.0', language: 'en' }
        : newId(0x1234);
    const statement = { property: { id: property }, value: { type: 'value', content } };
    for (const [statements, pointer] of [
      [{ [property]: [statement] }, `/statements/${property}/0/value/content`],
      [
        {
          'schema:author': [
            { property: { id: 'schema:author' }, value: { type: 'somevalue' }, qualifiers: [statement] },
          ],
        },
        '/statements/schema:author/0/qualifiers/0/value/content',
      ],
      [
        {
          'schema:author': [
            { property: { id: 'schema:author' }, value: { type: 'somevalue' }, references: [{ parts: [statement] }] },
          ],
        },
        '/statements/schema:author/0/references/0/parts/0/value/content',
      ],
    ] as const) {
      expect(
        checkSubjectInput({ type: 'schema:Book', labels: { en: 'Example' }, statements }, release, rejectContent, true)
          .violations,
      ).toEqual(property === 'schema:abstract' ? [] : [{ pointer, code: 'unsupported' }]);
    }
  }
});
