import { beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { authoritativeTimeValue } from '../../src/command/command.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { accessCommandAuthorization, type Access } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { itemFacts } from '../../src/semantic/item.ts';
import { updateSubjectIdentity } from '../../src/semantic/subject.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createRealAccess } from './real-access.ts';
import {
  assertGrowthAccessPaths,
  checkGrowth,
  openGrowthDatabase,
  seed,
  type Population,
  type Row,
} from '../support/growth.ts';
import { openSemanticTestDatabase } from './support/database.ts';

// Shared interface declarations only: importing these types never registers this test elsewhere.
export type SubjectKey = { route: number; id: string };
export type PublicationEntry = {
  id: string;
  labels: { language: string; value: string }[];
  lastModified?: string;
  originalLanguage?: string;
};
export type PublicationSnapshot = {
  generation: string;
  readiness: 'cold' | 'repairing' | 'ready';
  publicEffectiveAt: string | null;
  evidence: 'known' | 'missing';
  completedPosition: string;
  witnesses: { kind: 'fact' | 'cover' | 'relation'; key: string }[];
};
export type PublicationStore = {
  read(subject: SubjectKey): Promise<PublicationSnapshot | null>;
  readCurrent(subject: SubjectKey): Promise<PublicationEntry | null>;
};
export type PublicationRunner = {
  requestRebuild(subject: SubjectKey): Promise<void>;
  step(options: { limit: number }): Promise<{ processed: number; next: string | null; done: boolean }>;
};

const { pool, admin } = openSemanticTestDatabase();
const origin = Date.now();
let now = new Date(origin);
let liveTime = '';
const clock = () => now;
const at = (n: number) => (now = new Date(origin + n * 1000)).toISOString();
const accounts = { editor: '019a1b2c-3d4e-7f00-8a00-ed170e000181' };
const actions = [
  'subject:create',
  'subject:read',
  'statement:propose',
  'context:create',
  'context:accept',
  'context:adopt',
  'moderation:hide',
  'moderation:takedown',
];
const routeKey = new Uint8Array(32).fill(81);
const real = await createRealAccess(admin, accounts, actions, { clock });
let access: Access;
const app = createKernel({
  pool,
  routeKey,
  receiptKeys: testReceiptKeys(),
  tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(82)]]) },
  clock,
  writeRate: real.writeRate,
  access(config) {
    const base = real.access(config);
    access = deriveAccess(base, {
      async authorize(tx, actor, action, resource, evidence, time) {
        const allowed = await base.authorize(tx, actor, action, resource, evidence, time);
        if (allowed && time && !action.endsWith(':read')) {
          liveTime = new Date(authoritativeTimeValue(time)).toISOString();
          // Make a second domain-clock call observably wrong without replacing command execution.
          now = new Date(now.getTime() + 37);
        }
        return allowed;
      },
    });
    return access;
  },
});
beforeAll(async () => {
  await bootstrapRelease(pool, bundledRelease);
  await admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
    routeOf(accounts.editor),
    accounts.editor,
  ]);
  for (const action of actions) await real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
}, 60_000);

async function post(path: string, body: unknown, status = 200, key = randomUUID()) {
  const send = () =>
    app.handle(
      new Request(`http://kernel.test${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${real.bearer('editor')}`,
          'content-type': 'application/json',
          'idempotency-key': `"${key}"`,
        },
        body: JSON.stringify(body),
      }),
    );
  let response = await send();
  let value = (await response.json()) as Record<string, any>;
  for (
    let retry = 0;
    retry < 2 &&
    response.status === 503 &&
    value.code === 'overloaded' &&
    value.retryable === true &&
    value.effect_status === 'not_applied';
    retry++
  ) {
    response = await send();
    value = (await response.json()) as Record<string, any>;
  }
  expect([path, response.status, response.status === status ? null : value]).toEqual([path, status, null]);
  return value;
}
const statement = (property: string, content: string) => ({
  property: { id: property },
  value: { type: 'value', content },
});
async function proposal(id: string, content: string) {
  return (
    await post(
      `/v1/subjects/${id}/candidates`,
      {
        statement: {
          ...statement('schema:inLanguage', content),
          references: [{ parts: [statement('schema:url', 'https://example.test/source')] }],
        },
      },
      201,
    )
  ).candidate as string;
}
async function select(id: string, candidate: string, context = GLOBAL_CONTEXT) {
  await post(`/v1/subjects/${id}/candidates/${candidate}:accept`, { context, expected_head: null });
  const result = await admin.query(
    `SELECT max(head)::int AS head FROM semantic.adoption
    WHERE route=$1 AND subject_id=$2 AND context_id=$3`,
    [routeOf(id), id, context],
  );
  await post(`/v1/subjects/${id}:adopt`, {
    context,
    property: 'schema:inLanguage',
    mode: 'replace',
    selection: [{ candidate, rank: 'normal' }],
    expected_head: result.rows[0].head,
  });
}

test('local public component changes retain command time while private activity and replay do not', async () => {
  at(1);
  const subject = (
    await post(
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: 'Local clock' },
        statements: {
          'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
          'schema:url': [statement('schema:url', 'https://example.test/survivor')],
        },
      },
      201,
    )
  ).subject;
  const createdAt = liveTime;
  expect(createdAt).not.toBe('');
  // No feed route, repair runner or Content implementation is required for this slice.
  const path = '../../src/semantic/subject-page-publication-store.ts';
  const module = await import(path).catch(() => ({}));
  expect(typeof (module as any).createSubjectPagePublicationStore, 'production store factory').toBe('function');
  const store: PublicationStore = (module as any).createSubjectPagePublicationStore({
    pool,
    access: access!,
    clock,
    routeKey,
  });
  const indexes = (
    await admin.query(`SELECT tablename, indexdef FROM pg_indexes
    WHERE schemaname='semantic' AND tablename LIKE 'subject_page_%'`)
  ).rows;
  const primaryKeys = {
    subject_page_publication: '(route, subject_id)',
    subject_page_component: '(route, subject_id, component_kind, component_key)',
    subject_page_dependency: '(route, subject_id, owner_kind, owner_route, owner_key, component_key)',
    subject_page_change: '(route, subject_id, "position")',
    subject_page_repair: '(route, subject_id)',
    subject_page_owner_dependency: '(route, owner_kind, owner_key, source_route, source_subject_id, component_key)',
    subject_page_fanout: '(route, owner_kind, owner_key, change_id)',
  };
  for (const [table, columns] of Object.entries(primaryKeys)) {
    const constraint = await admin.query(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid=$1::regclass AND contype='p'`,
      [`semantic.${table}`],
    );
    expect(constraint.rows.map((row) => row.definition)).toEqual([`PRIMARY KEY ${columns}`]);
  }
  for (const [table, columns] of [
    ['subject_page_change', '(route, subject_id, change_id)'],
    ['subject_page_repair', '(route, state, available_at, subject_id)'],
  ])
    expect(indexes.some((row) => row.tablename === table && row.indexdef.includes(columns))).toBe(true);
  expect(
    indexes.some(
      (row) =>
        row.tablename === 'subject_page_change' &&
        row.indexdef.includes('UNIQUE INDEX') &&
        row.indexdef.includes('(route, subject_id, change_id)'),
    ),
  ).toBe(true);
  expect(
    (
      await admin.query(`SELECT is_nullable FROM information_schema.columns
    WHERE table_schema='semantic' AND table_name='subject_page_publication' AND column_name='public_effective_at'`)
    ).rows,
  ).toEqual([{ is_nullable: 'YES' }]);
  const key = { route: routeOf(subject.id)!, id: subject.id };
  async function shown(time: string, label = 'Local clock', originalLanguage: string | null = 'ja') {
    const snapshot = await store.read(key);
    expect(snapshot?.publicEffectiveAt).toBe(time);
    expect(snapshot?.evidence).toBe('known');
    expect(snapshot!.witnesses.length).toBeGreaterThan(0);
    expect(snapshot!.witnesses.length).toBeLessThanOrEqual(8);
    expect(new Set(snapshot!.witnesses.map((w) => `${w.kind}:${w.key}`)).size).toBe(snapshot!.witnesses.length);
    expect(await store.readCurrent(key)).toEqual({
      id: subject.id,
      labels: [{ language: 'en', value: label }],
      lastModified: time,
      ...(originalLanguage === null ? {} : { originalLanguage }),
    });
  }
  await shown(createdAt);
  at(2);
  const candidate = await proposal(subject.id, 'en');
  await post(`/v1/subjects/${subject.id}/candidates/${candidate}:accept`, {
    context: GLOBAL_CONTEXT,
    expected_head: null,
  });
  const unshown = await proposal(subject.id, 'fr');
  await post(`/v1/subjects/${subject.id}/candidates/${unshown}:hide`, { reason: 'Never shown' });
  const context = (await post('/v1/contexts', { labels: { en: 'Private' } }, 201)).context.id;
  const privateCandidate = await proposal(subject.id, 'de');
  await select(subject.id, privateCandidate, context);
  await shown(createdAt);
  const head = await admin.query(
    `SELECT max(head)::int AS head FROM semantic.adoption
    WHERE route=$1 AND subject_id=$2 AND context_id=$3`,
    [key.route, key.id, GLOBAL_CONTEXT],
  );
  at(3);
  await post(`/v1/subjects/${subject.id}:adopt`, {
    context: GLOBAL_CONTEXT,
    property: 'schema:inLanguage',
    mode: 'replace',
    selection: [{ candidate, rank: 'normal' }],
    expected_head: head.rows[0].head,
  });
  await shown(liveTime, 'Local clock', 'en');
  at(4);
  const hidePath = `/v1/subjects/${subject.id}/candidates/${candidate}:hide`;
  const hideBody = { reason: 'Selected removal' };
  const receipt = randomUUID();
  await post(hidePath, hideBody, 200, receipt);
  const hiddenAt = liveTime;
  await shown(hiddenAt, 'Local clock', null);
  at(5);
  await post(`/v1/subjects/${subject.id}/candidates/${candidate}:restore`, { reason: 'Selected restoration' });
  const restoredAt = liveTime;
  await shown(restoredAt, 'Local clock', 'en');
  const beforeReplay = await store.read(key);
  at(6);
  await post(hidePath, hideBody, 200, receipt);
  expect(await store.read(key)).toEqual(beforeReplay);
  await shown(restoredAt, 'Local clock', 'en');

  // Identity writes use the real Access formula at the live attempt, as the native helper requires.
  const actor = await access!.authenticate(real.bearer('editor'), { pool, deadline: Date.now() + 30_000 });
  if (actor.kind !== 'account') throw new Error('Expected the native publication editor');
  const authorization = await accessCommandAuthorization(
    access!,
    actor,
    'subject:create',
    { route: 0, id: GLOBAL_CONTEXT },
    { pool, deadline: Date.now() + 30_000 },
    () => new Error('Native publication identity update denied'),
  );
  const labelRequestedAt = at(7);
  const identityOptions = {
    subject: subject.id,
    labels: { en: 'Changed label' },
    release: { digest: bundledDigest, release: bundledRelease },
    actor,
    idempotencyKey: randomUUID(),
    authorization,
    clock,
  };
  await updateSubjectIdentity(pool, identityOptions);
  expect(liveTime, 'identity commands must forward the configured domain clock').toBe(labelRequestedAt);
  const labelAt = liveTime;
  await shown(labelAt, 'Changed label', 'en');
  const title = (await post('/v1/subjects', { type: 'schema:Book', labels: { en: 'Title only' } }, 201)).subject;
  expect(await store.readCurrent({ route: routeOf(title.id)!, id: title.id })).toBeNull();
  const privateOnly = await proposal(title.id, 'fr');
  expect(await store.readCurrent({ route: routeOf(title.id)!, id: title.id })).toBeNull();
  await select(title.id, privateOnly, context);
  expect(await store.readCurrent({ route: routeOf(title.id)!, id: title.id })).toBeNull();
  await post(`/v1/subjects/${subject.id}:hide`, { reason: 'Original gate overrides stored witness' });
  expect(await store.readCurrent(key)).toBeNull();

  // Legal legacy source rows only: no publication/component/dependency truth or retained command time.
  const oldId = newId(0);
  const tx = randomUUID();
  await admin.query(
    `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,current_facts,current_release)
    VALUES (0,$1,'schema:Book',$2,2,$3)`,
    [oldId, tx, bundledDigest],
  );
  await admin.query(
    `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
    VALUES (0,$1,1,'create',$2,$3)`,
    [oldId, bundledDigest, tx],
  );
  for (const fact of itemFacts(
    oldId,
    {
      labels: { en: 'Legacy' },
      statements: {
        'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
      },
    },
    'schema:Book',
    bundledRelease,
  )) {
    const row = {
      ...fact,
      route: 0,
      subject_id: oldId,
      recorded_transaction_id: tx,
      release: fact.kind === 'statement' ? bundledDigest : null,
    };
    const keys = Object.keys(row);
    await admin.query(
      `INSERT INTO semantic.fact (${keys.join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')})`,
      Object.entries(row).map(([key, value]) => (key === 'body' ? JSON.stringify(value) : value)),
    );
  }
  const oldKey = { route: 0, id: oldId };
  await admin.query(`INSERT INTO semantic.partition_subjects(partition_no,visible) VALUES (0,1)
    ON CONFLICT(partition_no) DO UPDATE SET visible=semantic.partition_subjects.visible+1`);
  expect((await store.read(oldKey))?.publicEffectiveAt ?? null).toBeNull();
  at(8);
  const next = await proposal(oldId, 'en');
  expect((await store.read(oldKey))?.publicEffectiveAt ?? null).toBeNull();
  at(9);
  await select(oldId, next);
  expect((await store.read(oldKey))?.publicEffectiveAt).toBe(liveTime);
  expect((await store.readCurrent(oldKey))?.lastModified).toBe(liveTime);
}, 120_000);

test('native publication transition and current proof cost excludes unrelated components and history', async () => {
  const db = await openGrowthDatabase();
  try {
    await bootstrapRelease(db.pool, bundledRelease);
    const growthAccounts = { editor: newId(0x186) };
    const fixture = await createRealAccess(db.admin, growthAccounts, actions, { clock });
    for (const action of actions) await fixture.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
    await db.admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
      routeOf(growthAccounts.editor),
      growthAccounts.editor,
    ]);
    const routeKey = new Uint8Array(32).fill(87);
    let resolved: Access;
    const kernel = createKernel({
      pool: db.pool,
      routeKey,
      clock,
      receiptKeys: testReceiptKeys(),
      tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(88)]]) },
      writeRate: fixture.writeRate,
      access(config) {
        resolved = fixture.access(config);
        return resolved;
      },
    });
    async function command(path: string, body: unknown, status = 200) {
      const key = randomUUID();
      const send = () =>
        kernel.handle(
          new Request(`http://kernel.test${path}`, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${fixture.bearer('editor')}`,
              'content-type': 'application/json',
              'idempotency-key': `"${key}"`,
            },
            body: JSON.stringify(body),
          }),
        );
      let response = await send();
      let value = (await response.json()) as Record<string, any>;
      for (
        let retry = 0;
        retry < 2 &&
        response.status === 503 &&
        value.code === 'overloaded' &&
        value.retryable === true &&
        value.effect_status === 'not_applied';
        retry++
      ) {
        response = await send();
        value = (await response.json()) as Record<string, any>;
      }
      expect([path, response.status, response.status === status ? null : value]).toEqual([path, status, null]);
      return value;
    }
    const subject = (
      await command(
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: 'Growth command' },
          statements: {
            'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
          },
        },
        201,
      )
    ).subject;
    const route = routeOf(subject.id)!;
    const key = { route, id: subject.id };
    const selected = subject.statements['schema:inLanguage'][0].id;
    const path = '../../src/semantic/subject-page-publication-store.ts';
    const module = await import(path).catch(() => ({}));
    expect(typeof (module as any).createSubjectPagePublicationStore).toBe('function');
    const store: PublicationStore = (module as any).createSubjectPagePublicationStore({
      pool: db.pool,
      access: resolved!,
      clock,
      routeKey,
    });
    for (const axis of ['population', 'noindex', 'history', 'degree'] as const) {
      const otherRoute = axis === 'population' ? route ^ 0xfff0 : route;
      const home = otherRoute >> 4;
      type Head = { epoch: number; position: string };
      // Every recorded transaction needs its own owner history. Otherwise only the repeated
      // measurements grow the heaps probed by disclosure and deferred erasure capture.
      const population = (head: Head, from: number): Population => ({
        name: `native-publication-${axis}`,
        hotPartition: route >> 4,
        rows: ({ ordinal }) => {
          const candidate = axis === 'history' ? newId(route) : undefined;
          const id: string = candidate ? subject.id : newId(otherRoute);
          const revision = candidate ? ordinal + 2 : 1;
          const tx = randomUUID();
          const location = {
            partition_no: home,
            epoch: head.epoch,
            position: String(BigInt(head.position) + BigInt(ordinal - from + 1)),
          };
          const envelope = {
            ...location,
            transaction_id: tx,
            principal_kind: 'account',
            principal_id: growthAccounts.editor,
          };
          const events = candidate
            ? [
                { type: 'com.rezics.subject.revised.v1', data: { id, revision, kind: 'propose' } },
                { type: 'com.rezics.statement.proposed.v1', data: { candidate, revision } },
              ]
            : [{ type: 'com.rezics.subject.created.v1', data: { id } }];
          const history = {
            'core.receipt': [
              {
                ...envelope,
                command_kind: candidate ? 'subject.propose' : 'subject.create',
                idempotency_key: randomUUID(),
                request_digest: createHash('sha256').update(tx).digest(),
                response: candidate ? { candidate, revision } : { id, revision },
              },
            ],
            'core.outbox': events.map((event, event_seq) => ({
              ...location,
              event_seq,
              event_count: events.length,
              id: newId(otherRoute),
              subject: id,
              ...event,
            })),
            'editorial.write_basis': [{ ...envelope, client_id: 'web', requested_by: null }],
            'semantic.revision': [
              {
                route: otherRoute,
                subject_id: id,
                revision,
                kind: candidate ? 'propose' : 'create',
                release: bundledDigest,
                recorded_transaction_id: tx,
              },
            ],
          };
          if (candidate)
            return {
              ...history,
              'semantic.candidate': [
                {
                  route,
                  subject_id: id,
                  candidate_id: candidate,
                  slot_id: newId(route),
                  property: 'schema:inLanguage',
                  rank: 'normal',
                  statement: { value: { type: 'value', content: 'ja' }, qualifiers: [], references: [] },
                  release: bundledDigest,
                  revision,
                  origin: 'proposal',
                  view_order: 0,
                },
              ],
            };
          const rows: Record<string, Row[]> = {
            'semantic.subject': [
              {
                route: otherRoute,
                subject_id: id,
                type: axis === 'degree' ? 'schema:Person' : 'schema:Book',
                recorded_transaction_id: tx,
                current_facts: 1,
                current_release: bundledDigest,
              },
            ],
            ...history,
            'semantic.fact': itemFacts(id, { labels: { en: `Unrelated ${ordinal}` } }).map((f) => ({
              ...f,
              route: otherRoute,
              subject_id: id,
              recorded_transaction_id: tx,
              release: null,
              relation: false,
            })),
          };
          if (axis === 'degree') {
            const relation = itemFacts(
              subject.id,
              { statements: { 'schema:author': [statement('schema:author', id)] } },
              'schema:Book',
              bundledRelease,
            )[0]!;
            rows['semantic.fact']!.push({
              ...relation,
              route,
              subject_id: subject.id,
              recorded_transaction_id: tx,
              release: bundledDigest,
              relation: true,
            });
            rows['semantic.outbound_link'] = [
              {
                route,
                subject_id: subject.id,
                property: 'schema:author',
                context_id: GLOBAL_CONTEXT,
                filter_value: '00000000-0000-0000-0000-000000000000',
                order_key: String(ordinal).padStart(8, '0'),
                target_subject_id: id,
                statement_id: relation.statement_id,
                slot_id: relation.slot_id,
                relation: true,
                source_type: 'schema:Book',
                source_revision: 1,
                target_type: 'schema:Person',
                value: 'value',
                present: true,
                recorded_transaction_id: tx,
              },
            ];
            rows['semantic.inbound_link'] = [
              {
                route,
                subject_id: id,
                property: 'schema:author',
                source_subject_id: subject.id,
                statement_id: relation.statement_id,
                source_revision: 1,
                present: true,
                recorded_transaction_id: tx,
              },
            ];
          }
          return rows;
        },
        finish: async (admin, range) => {
          if (axis !== 'history')
            await admin.query(
              `INSERT INTO semantic.partition_subjects(partition_no,visible) VALUES ($1,$2)
            ON CONFLICT(partition_no) DO UPDATE SET visible=semantic.partition_subjects.visible+EXCLUDED.visible`,
              [home, range.to - range.from],
            );
          if (axis === 'degree')
            await admin.query(
              `INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
            VALUES ($1,$2,'schema:author','00000000-0000-0000-0000-000000000000',$3)
            ON CONFLICT(route,subject_id,property,filter_value) DO UPDATE SET value=EXCLUDED.value`,
              [route, subject.id, range.to],
            );
        },
      });
      const report = await checkGrowth(db, {
        name: `native publication transition and current proof: ${axis}`,
        scales: [1, 8, 64],
        warmups: 1,
        repetitions: 3,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        grow: async (database, scale, previous) => {
          // Hide and restore also advance the home. Reserve each range against its current
          // head in this private fixture so deferred locator delivery never predates its source.
          const from = previous * 32;
          const to = scale * 32;
          const {
            rows: [head],
          } = await database.admin.query<Head>(
            `UPDATE core.partition SET position=position+$2::bigint
             WHERE partition_no=$1 AND write_state='active'
             RETURNING epoch, (position-$2::bigint)::text AS position`,
            [home, to - from],
          );
          if (!head) throw new Error('Publication population requires an active home');
          await seed({ pool: database.pool, admin: database.admin }, population(head, from), { from, to });
        },
        operation: async () => {
          now = new Date(now.getTime() + 1000);
          await command(`/v1/subjects/${subject.id}/candidates/${selected}:hide`, { reason: 'Changed component only' });
          now = new Date(now.getTime() + 1000);
          await command(`/v1/subjects/${subject.id}/candidates/${selected}:restore`, {
            reason: 'Changed component only',
          });
          expect((await store.read(key))?.publicEffectiveAt).toBe(now.toISOString());
          expect((await store.readCurrent(key))?.id).toBe(subject.id);
        },
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([1, 8, 64]);
      assertGrowthAccessPaths(report.name, report.samples, ['core.receipt', 'editorial.write_basis']);
      for (const sample of report.samples) {
        expect(sample.repetitions).toHaveLength(3);
        const names = Object.keys(sample.cost.relations);
        expect(names.some((name) => /subject_page_publication/.test(name))).toBe(true);
        expect(names.some((name) => /fact|outbound_link/.test(name))).toBe(true);
        expect(names.some((name) => /permission|grant|policy|closure|resource|moderation/.test(name))).toBe(true);
      }
    }
  } finally {
    await db.close();
  }
}, 240_000);

test('publication original language follows current public names ranks fallback and unknown omission', async () => {
  const path = '../../src/semantic/subject-page-publication-store.ts';
  const module = await import(path);
  const store: PublicationStore = module.createSubjectPagePublicationStore({ pool, access: access!, clock, routeKey });
  const make = async (name: string, facts: Record<string, unknown[]>) =>
    (
      await post(
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: name, fr: `${name} français`, ja: `${name} 日本語` },
          statements: { 'schema:url': [statement('schema:url', 'https://example.test/public-survivor')], ...facts },
        },
        201,
      )
    ).subject;
  const mono = (language: string, rank: 'normal' | 'preferred') => ({
    property: { id: 'schema:name' },
    value: { type: 'value', content: { language, text: `Original ${language}` } },
    rank,
  });
  const current = async (subject: { id: string }) => {
    const entry = await store.readCurrent({ route: routeOf(subject.id)!, id: subject.id });
    expect(entry?.id).toBe(subject.id);
    expect(entry!.labels.map((label) => label.language)).toEqual(['en', 'fr', 'ja']);
    return entry!;
  };
  const preferred = await make('Preferred name language', {
    'schema:name': [mono('ja', 'normal'), mono('fr', 'preferred')],
    'schema:inLanguage': [statement('schema:inLanguage', 'en')],
  });
  expect((await current(preferred)).originalLanguage).toBe('fr');
  const normal = await make('Normal name language', {
    'schema:name': [mono('ja', 'normal')],
    'schema:inLanguage': [statement('schema:inLanguage', 'en')],
  });
  expect((await current(normal)).originalLanguage).toBe('ja');
  const fallback = await make('Language property fallback', {
    'schema:inLanguage': [statement('schema:inLanguage', 'en')],
  });
  expect((await current(fallback)).originalLanguage).toBe('en');
  const unknown = await make('Unknown original language', {});
  expect(Object.hasOwn(await current(unknown), 'originalLanguage')).toBe(false);

  const candidate = (
    await post(
      `/v1/subjects/${fallback.id}/candidates`,
      {
        statement: {
          ...mono('ja', 'normal'),
          references: [{ parts: [statement('schema:url', 'https://example.test/original-name')] }],
        },
      },
      201,
    )
  ).candidate as string;
  await post(`/v1/subjects/${fallback.id}/candidates/${candidate}:accept`, {
    context: GLOBAL_CONTEXT,
    expected_head: null,
  });
  await post(`/v1/subjects/${fallback.id}:adopt`, {
    context: GLOBAL_CONTEXT,
    property: 'schema:name',
    mode: 'replace',
    selection: [{ candidate, rank: 'normal' }],
    expected_head: null,
  });
  expect((await current(fallback)).originalLanguage).toBe('ja');
  await post(`/v1/subjects/${fallback.id}/candidates/${candidate}:hide`, { reason: 'Withhold original name' });
  expect((await current(fallback)).originalLanguage).toBe('en');
});
