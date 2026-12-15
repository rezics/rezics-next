import { beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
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
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import {
  assertPublicationHistory,
  seedSubjectPagePopulation,
  subjectPageAxes,
} from './support/subject-page-population.ts';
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

async function post(path: string, body: unknown, status = 200, key = randomUUID(), bearer = real.bearer('editor')) {
  const send = () =>
    app.handle(
      new Request(`http://kernel.test${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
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
    for (const axis of subjectPageAxes) {
      const report = await checkGrowth(db, {
        name: `native publication transition and current proof: ${axis}`,
        scales: [1, 8, 64],
        warmups: 1,
        repetitions: 3,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        grow: async (database, scale, previous) => {
          await seedSubjectPagePopulation(
            database,
            axis,
            key,
            { from: previous * 32, to: scale * 32 },
            { editor: growthAccounts.editor, post: command },
          );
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
      assertPublicationHistory(report);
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

test('a live native witness cannot expose a withdrawn imported label after a term correction', async () => {
  const extra = ['subject:batch_write', 'source_fence:takedown'];
  for (const action of extra) await real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
  const bearer = await real.bearerFor('editor', [...actions, ...extra]);
  const externalId = randomUUID();
  const batch = await post(
    '/v1/subjects:batchWrite',
    {
      commands: [
        {
          op: 'create',
          key: randomUUID(),
          source: {
            source: 'openlibrary',
            external_id: externalId,
            record_revision: '1',
            digest: 'c'.repeat(64),
            converter_revision: 'openlibrary@1',
            field_group: 'facts',
          },
          subject: { type: 'schema:Book', labels: { en: 'Imported' } },
        },
      ],
    },
    200,
    randomUUID(),
    bearer,
  );
  expect(batch.results[0].status).toBe(201);
  const id = batch.results[0].value.id as string;
  const subject = { route: routeOf(id)!, id };
  const corrected = await app.handle(
    new Request(`http://kernel.test/v1/subjects/${id}/terms`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json',
        'idempotency-key': `"${randomUUID()}"`,
        'if-match': '"1"',
      },
      body: JSON.stringify({ labels: { en: 'Corrected', ja: 'Native' } }),
    }),
  );
  expect(corrected.status).toBe(200);
  await select(id, await proposal(id, 'fr'));
  const { createSubjectPagePublicationStore } = await import('../../src/semantic/subject-page-publication-store.ts');
  const store = createSubjectPagePublicationStore({ pool, access: access!, clock, routeKey });
  const native = { language: 'ja', value: 'Native' };
  expect(await store.readCurrent(subject)).toMatchObject({
    id,
    originalLanguage: 'fr',
    labels: [{ language: 'en', value: 'Corrected' }, native],
  });

  await post(
    '/v1/sourceFences:takedown',
    {
      source: 'openlibrary',
      externalId,
      fieldGroup: 'facts',
      reason: 'Withdraw the imported term',
    },
    200,
    randomUUID(),
    bearer,
  );
  const withdrawnAt = liveTime;
  // No relay or repair has run. The en head still depends on its original
  // support, even though the current fact and ja share a native edit.
  const visible = await store.readCurrent(subject);
  expect(visible?.id).toBe(id);
  expect(visible?.originalLanguage).toBe('fr');
  expect(visible?.labels).toEqual([native]);

  const { readSubjectPageLabel } = await import('../../src/semantic/subject-page-publication-native.ts');
  // A named account creates the native node and label in one transaction.
  const { ensureAccountAgent } = await import('../../src/semantic/account-agents.ts');
  const birth = await ensureAccountAgent(pool, {
    account: accounts.editor,
    kind: 'person',
    name: 'Native pair',
    language: 'en',
  });
  expect(birth.created).toBe(true);
  const agent = { route: routeOf(birth.subject.id)!, id: birth.subject.id };
  const origins = await admin.query(
    `SELECT count(*)::int AS revisions,count(DISTINCT recorded_transaction_id)::int AS transactions
     FROM semantic.revision WHERE route=$1 AND subject_id=$2`,
    [agent.route, agent.id],
  );
  expect(origins.rows).toEqual([{ revisions: 2, transactions: 1 }]);
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    expect((await readSubjectPageLabel(client, agent, 'en', routeKey))?.state.shown).toBe(true);
    const withdrawn = await readSubjectPageLabel(client, subject, 'en', routeKey);
    expect(withdrawn?.state.shown).toBe(false);
    expect(withdrawn?.dependencies.map(({ kind }) => kind)).toEqual(['source-fence']);
    // A takedown can precede the reverse edge. Charge its original time even
    // when the repair has no delivery or prior generation to inherit.
    const { createSubjectPageComponentReader } = await import('../../src/semantic/subject-page-publication-reader.ts');
    const [observed] = await createSubjectPageComponentReader(
      client,
      subject,
      routeKey,
    )([{ component: { kind: 'label', key: 'en' } }]);
    expect(observed).toMatchObject({ after: { shown: false }, evidence: 'known' });
    expect(new Date(observed!.effectiveAt!).toISOString()).toBe(withdrawnAt);
    expect((await readSubjectPageLabel(client, subject, 'ja', routeKey))?.state.shown).toBe(true);
    // A missing or ambiguous revision cannot prove a native origin. Exercise
    // the actual recovery reader without committing damaged fixture state.
    const conflicting = await client.query(
      `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
       SELECT route,subject_id,1000,'identity',release,recorded_transaction_id
       FROM semantic.revision WHERE route=$1 AND subject_id=$2 AND revision=1`,
      [subject.route, id],
    );
    expect(conflicting.rowCount).toBe(1);
    expect(await readSubjectPageLabel(client, subject, 'en', routeKey)).toBeUndefined();
    const missing = await client.query(
      `UPDATE semantic.term_head SET support_transaction_id=$3
       WHERE route=$1 AND subject_id=$2 AND kind='label' AND language='en'`,
      [subject.route, id, randomUUID()],
    );
    expect(missing.rowCount).toBe(1);
    expect(await readSubjectPageLabel(client, subject, 'en', routeKey)).toBeUndefined();
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}, 60_000);
