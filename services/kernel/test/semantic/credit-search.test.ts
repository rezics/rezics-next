import { beforeAll, expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { runCommand } from '../../src/command/command.ts';
import { createPool, withoutQueryAccounting, withQueryAccounting } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { accessCommandAuthorization } from '../../src/request/access.ts';
import { createKernelCreditSearchSource, createKernelRuntimeDefaults } from '../../src/composition/runtime-defaults.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { subjectListingSource } from '../../src/library/listing-counts.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { CREDIT_SEARCH_LIMITS } from '../../src/search/credit-search.ts';
import { createBookIndexSourceAdmission, readCreditIndexSnapshot } from '../../src/search/credit-index.ts';
import { assertNativeGenerationActionsVisible } from '../../src/search/generations.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import type { SearchNativePorts } from '../../src/search/native-ports.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { createSearchWriterGuard, readSearchWriterGenerationActions } from '../../src/search/writer-guard.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  createCreditSearchSource,
  receiveCreditSearch,
  receiveCreditSearchMatch,
} from '../../src/semantic/credit-search.ts';
import { mergeSubjects } from '../../src/semantic/merges.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import * as identityMappings from '../../src/semantic/identity-adapters/read.ts';
import { createRealAccess } from './real-access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import { openSemanticTestDatabase } from './support/database.ts';

// Each test drives the real HTTP command path and several native projections against the migrated database.
setDefaultTimeout(120_000);
const { pool, admin, databaseUrl } = openSemanticTestDatabase();
const routeKey = new Uint8Array(32).fill(91);
const adapter = createCreditSearchSource(pool, routeKey);

const tokens: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(92)]]) };
const ACTIONS = [
  'subject:create',
  'subject:read',
  'subject:merge',
  'statement:propose',
  'context:accept',
  'context:adopt',
  'moderation:hide',
  'moderation:takedown',
  'gate:subject_identity',
];
const accounts = { editor: newId(44000) };
const realAccess = await createRealAccess(admin, accounts, ACTIONS);
beforeAll(async () => {
  for (const action of ACTIONS) await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
  expect(await bootstrapRelease(pool, bundledRelease)).toBe(bundledDigest);
});
const kernel = createKernel({
  pool,
  access: realAccess.access,
  tokens,
  routeKey,
  writeRate: createWriteRateLimiter({
    secret: 'semantic-credit-search-write-rate-secret-32b',
    overrides: JSON.stringify(
      Object.fromEntries(
        ['new-account', 'member', 'trusted', 'service'].map((kind) => [
          kind,
          { write: { maximum: 100000, seconds: 60 } },
        ]),
      ),
    ),
  }),
  receiptKeys: testReceiptKeys(),
});

async function call(method: string, path: string, body?: unknown, extra?: Record<string, string>) {
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${realAccess.bearer('editor')}`,
        ...(body === undefined
          ? {}
          : { 'idempotency-key': `"${randomUUID()}"`, 'content-type': 'application/json', ...extra }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return { response, body: (await response.json()) as Record<string, any> };
}
async function ok(path: string, body: unknown, status = 200, extra?: Record<string, string>) {
  const answer = await call('POST', path, body, extra);
  expect(answer.response.status, JSON.stringify(answer.body)).toBe(status);
  return answer.body;
}
const value = (content: unknown) => ({ type: 'value', content });
const statement = (property: string, content: unknown, qualifiers?: unknown[]) => ({
  property: { id: property },
  value: value(content),
  ...(qualifiers ? { qualifiers } : {}),
});
async function person(name: string, aliases?: Record<string, string[]>) {
  return (
    await ok('/v1/subjects', { type: 'schema:Person', labels: { en: name }, ...(aliases ? { aliases } : {}) }, 201)
  ).subject as Record<string, any>;
}
async function ready(subject: string) {
  const row = await admin.query<{ ready: boolean }>(
    'SELECT ready FROM semantic.search_selection_state WHERE subject_id = $1',
    [subject],
  );
  return row.rows[0]?.ready === true;
}
const authorOf = (work: Record<string, any>, target: string) =>
  (work.statements['schema:author'] as { id: string; value: { content: string } }[]).find(
    (entry) => entry.value.content === target,
  )!;

async function renamePerson(id: string, name: string) {
  await admin.query(
    `INSERT INTO semantic.fact (
       route, subject_id, slot_id, log_seq, operation, kind, language, property, statement_id, body,
       recorded_transaction_id, release, relation
     )
     SELECT route, subject_id, slot_id, log_seq + 1, 'assert', kind, language, property, statement_id,
            to_jsonb($2::text), $3::uuid, release, relation
     FROM semantic.current_term_fact
     WHERE subject_id = $1 AND kind = 'label' AND language = 'en'
     ORDER BY log_seq DESC
     LIMIT 1`,
    [id, name, randomUUID()],
  );
  await admin.query('UPDATE semantic.subject SET current_facts = current_facts WHERE subject_id = $1', [id]);
}

test('installed adapter and Search receiver match VN aliases and anime homonyms', async () => {
  const composed = createKernelCreditSearchSource(pool, routeKey);
  expect(composed.page).toBeDefined();
  expect(composed.current).toBeDefined();
  expect(composed.unchanged).toBeDefined();
  const writer = await person('Urobuchi Gen', { en: ['Nitroplus'], ja: ['虚淵玄'] });
  const satoA = await person('Sato');
  const satoB = await person('Sato');
  const vn = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:VideoGame',
        labels: { en: 'Fate Extra CCC' },
        statements: {
          'schema:author': [
            statement('schema:author', writer.id, [
              { property: { id: 'schema:position' }, value: value('1') },
              { property: { id: 'wdt:P1932' }, value: value('Urobuchi') },
            ]),
          ],
        },
      },
      201,
    )
  ).subject as Record<string, any>;
  const character = (await ok('/v1/subjects', { type: 'wd:Q95074', labels: { en: 'Heroine' } }, 201)).subject as Record<
    string,
    any
  >;
  const role = (await ok('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Lead voice' } }, 201))
    .subject as Record<string, any>;
  const anime = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:TVSeries',
        labels: { en: 'Homonym Cast' },
        statements: {
          'wdt:P725': [
            statement('wdt:P725', satoA.id, [
              { property: { id: 'wdt:P3831' }, value: value(role.id) },
              { property: { id: 'wdt:P453' }, value: value(character.id) },
            ]),
            // An ID-shaped string qualifier is not an item dependency.
            statement('wdt:P725', satoB.id, [{ property: { id: 'wdt:P1932' }, value: value(role.id) }]),
          ],
        },
      },
      201,
    )
  ).subject as Record<string, any>;

  const vnProjection = await receiveCreditSearch(composed, vn.id);
  expect(vnProjection.state).toBe('complete');
  if (vnProjection.state !== 'complete') throw new Error('complete VN projection');
  const writerNames = vnProjection.names.filter((name) => name.targetId === writer.id).map((name) => name.name.value);
  expect(writerNames).toEqual(expect.arrayContaining(['Urobuchi Gen', 'Nitroplus', '虚淵玄']));
  expect(vnProjection.names[0]!.qualifiers).toEqual(
    expect.arrayContaining([
      { property: 'schema:position', value: '1' },
      { property: 'wdt:P1932', value: 'Urobuchi' },
    ]),
  );
  expect(await receiveCreditSearchMatch(composed, vnProjection, vnProjection.names[0]!)).toBe('current');

  const animeProjection = await receiveCreditSearch(composed, anime.id);
  expect(animeProjection.state).toBe('complete');
  if (animeProjection.state !== 'complete') throw new Error('complete anime projection');
  const satos = [...new Set(animeProjection.names.map((name) => name.targetId))].sort();
  expect(satos).toEqual([satoA.id, satoB.id].sort());
  expect(animeProjection.names.every((name) => name.name.value === 'Sato')).toBe(true);
  expect(await receiveCreditSearchMatch(composed, animeProjection, animeProjection.names[1]!)).toBe('current');

  let publicProjection = animeProjection;
  for (const dependency of [role, character]) {
    const matched = publicProjection.names.find((name) => name.targetId === satoA.id)!;
    expect(matched.qualifiers).toEqual([
      { property: 'wdt:P3831', value: role.id },
      { property: 'wdt:P453', value: character.id },
    ]);
    await ok(`/v1/subjects/${dependency.id}:hide`, { reason: 'concealed credit qualifier' });
    expect(await composed.current(matched, publicProjection.observation)).toBe(false);
    expect(await composed.unchanged(anime.id, publicProjection.observation)).toBe(false);
    expect(await receiveCreditSearchMatch(composed, publicProjection, matched)).toBe('changed');

    const page = await composed.page({
      workId: anime.id,
      after: null,
      observation: null,
      limits: CREDIT_SEARCH_LIMITS,
    });
    expect(page.state).toBe('current');
    if (page.state !== 'current') throw new Error('current page with a hidden qualifier');
    expect(page.entries.map((entry) => entry.witness.targetId)).toEqual([satoB.id]);

    const concealed = await receiveCreditSearch(composed, anime.id);
    expect(concealed.state).toBe('complete');
    if (concealed.state !== 'complete') throw new Error('complete public sibling projection');
    expect(concealed.names.map((name) => name.targetId)).toEqual([satoB.id]);
    expect(concealed.names[0]!.qualifiers).toEqual([{ property: 'wdt:P1932', value: role.id }]);
    // Replaying the exact statement under a fresh observation must also check its dependencies.
    expect(await composed.current(matched, concealed.observation)).toBe(false);
    expect(await composed.unchanged(anime.id, concealed.observation)).toBe(true);
    expect(await receiveCreditSearchMatch(composed, concealed, concealed.names[0]!)).toBe('current');

    await ok(`/v1/subjects/${dependency.id}:restore`, { reason: 'restored credit qualifier' });
    expect(await composed.unchanged(anime.id, concealed.observation)).toBe(false);
    const restored = await receiveCreditSearch(composed, anime.id);
    expect(restored.state).toBe('complete');
    if (restored.state !== 'complete') throw new Error('complete restored credit projection');
    const restoredMatch = restored.names.find((name) => name.targetId === satoA.id)!;
    expect(restoredMatch.statementId).toBe(matched.statementId);
    expect(restoredMatch.qualifiers).toEqual(matched.qualifiers);
    expect(await receiveCreditSearchMatch(composed, restored, restoredMatch)).toBe('current');
    publicProjection = restored;
  }
});

test('an unready native selection reports preparing, resumes and then returns complete names', async () => {
  const author = await person('Resumed Author', { en: ['Resume Pen Name'] });
  const work = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:VideoGame',
        labels: { en: 'Selection continuation' },
        statements: { 'schema:author': [statement('schema:author', author.id)] },
      },
      201,
    )
  ).subject as Record<string, any>;
  await admin.query('UPDATE semantic.search_selection_state SET ready = false WHERE subject_id = $1', [work.id]);

  const preparing = await receiveCreditSearch(adapter, work.id);
  expect(preparing.state).toBe('preparing');
  expect(await ready(work.id)).toBe(true);

  const complete = await receiveCreditSearch(adapter, work.id);
  expect(complete.state).toBe('complete');
  if (complete.state !== 'complete') throw new Error('complete after selection resumes');
  expect(complete.names.map((name) => name.name.value)).toEqual(
    expect.arrayContaining(['Resumed Author', 'Resume Pen Name']),
  );
});

test('an empty Book credit cut survives unrelated writes and expires when the Book gains a credit', async () => {
  const work = (await ok('/v1/subjects', { type: 'schema:Book', labels: { en: 'Book without credits' } }, 201)).subject;
  const initial = await receiveCreditSearch(adapter, work.id);
  expect(initial).toMatchObject({ state: 'complete', names: [] });
  if (initial.state !== 'complete') throw new Error('complete empty projection');

  let leases = 0;
  const countLease = () => {
    leases++;
  };
  pool.on('acquire', countLease);
  try {
    const empty = await adapter.projectEmptyForIndex!(subjectPartition(work.id), [work.id]);
    expect(empty.get(work.id)).toEqual({ state: 'complete', names: [] });
    expect(leases).toBe(2);
  } finally {
    pool.off('acquire', countLease);
  }

  const author = await person('New Book Author');
  expect(await adapter.unchanged(work.id, initial.observation)).toBe(true);

  const { candidate } = await ok(
    `/v1/subjects/${work.id}/candidates`,
    {
      statement: {
        ...statement('schema:author', author.id),
        references: [{ parts: [statement('schema:url', 'https://example.test/credit')] }],
      },
    },
    201,
  );
  await ok(`/v1/subjects/${work.id}/candidates/${candidate}:accept`, { context: GLOBAL_CONTEXT, expected_head: null });
  await ok(`/v1/subjects/${work.id}:adopt`, {
    context: GLOBAL_CONTEXT,
    property: 'schema:author',
    target: author.id,
    mode: 'replace',
    selection: [{ candidate, rank: 'normal' }],
    expected_head: null,
  });
  expect(await adapter.unchanged(work.id, initial.observation)).toBe(false);
  expect((await adapter.projectEmptyForIndex!(subjectPartition(work.id), [work.id])).has(work.id)).toBe(false);
  expect(await receiveCreditSearch(adapter, work.id)).toMatchObject({
    state: 'complete',
    names: [expect.objectContaining({ targetId: author.id })],
  });
});

test.each([
  ['title only', false],
  ['title, tag and word count', true],
] as const)(
  'native rated Book credit opening for %s rejects a key added after Source releases',
  async (_, filtered) => {
    const tag =
      filtered && (await ok('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Book tag' } }, 201)).subject;
    let key = randomUUID();
    while (tag && subjectTarget(routeKey, accounts.editor, key).route >> 4 === subjectPartition(tag.id))
      key = randomUUID();
    const { id } = (
      await ok(
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: 'Credit opening' },
          ...(tag && {
            aliases: { en: ['Filtered edition'] },
            descriptions: { en: 'A Book indexed from current native terms' },
            statements: {
              'schema:keywords': [statement('schema:keywords', tag.id)],
              'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
            },
          }),
        },
        201,
        { 'idempotency-key': `"${key}"` },
      )
    ).subject;
    const home = subjectPartition(id);
    const ports = composeSearchNativePorts();
    const { source } = createRatedSubjectSource(pool, routeKey, adapter, ports);
    const { readForIndex: _indexOnly, ...stock } = source;
    async function read(reader: typeof stock) {
      let leases = 0;
      let statements = 0;
      let rawSeeks = 0;
      let nativeCloses = 0;
      let termReads = 0;
      const snapshot = await withQueryAccounting(
        {
          query(sql, _operands, dispatch) {
            statements++;
            if (sql.includes('FROM semantic.read_current_subject_terms(')) termReads++;
            if (sql.includes('FROM semantic.search_selected selected') && sql.includes('ANY(request.properties)'))
              rawSeeks++;
            if (sql.includes('AS no_credit_keys') && sql.includes('AS has_base_release')) nativeCloses++;
            return dispatch();
          },
          connection(dispatch) {
            leases++;
            return dispatch();
          },
        },
        () => readCreditIndexSnapshot(reader, home, [id]),
      );
      return { snapshot, leases, statements, rawSeeks, nativeCloses, termReads };
    }
    const control = await read(stock);
    const shared = await read(source);
    expect(shared.snapshot).toEqual(control.snapshot);
    expect(shared.snapshot.creditSearch?.get(id)).toEqual({ state: 'complete', names: [] });
    if (filtered) {
      expect(shared.snapshot.subjects[0]?.statements.map(({ property }) => property)).toEqual(
        expect.arrayContaining(['schema:keywords', 'schema:wordCount']),
      );
    }
    // Even the empty keyword sample must close over the current release.
    expect([control.leases, shared.leases]).toEqual(filtered ? [5, 4] : [4, 3]);
    expect(shared.statements).toBeLessThan(control.statements);
    expect([control.rawSeeks, shared.rawSeeks]).toEqual(filtered ? [2, 1] : [0, 0]);
    expect([control.nativeCloses, shared.nativeCloses]).toEqual([0, 1]);
    expect(await adapter.confirmEmptyBookForIndex!(pool, home, id, {})).toBeUndefined();

    const advanced = await runCommand(admin, { maintenance: true, partition: home }, async () => ({
      value: null,
      events: [{ type: 'com.rezics.fixture.created.v1', data: {} }],
    }));
    const reused = await read(source);
    expect(reused.snapshot).toEqual({ ...shared.snapshot, position: advanced.position });
    expect([shared.termReads, reused.termReads]).toEqual([1, 0]);
    expect(reused.statements).toBe(shared.statements - 1);

    const slot = randomUUID();
    const route = routeOf(id);
    if (tag) {
      await ok(`/v1/subjects/${tag.id}:hide`, { reason: 'Hide the related Book tag' });
      const withdrawn = await read(source);
      expect(withdrawn.termReads).toBe(0);
      expect(withdrawn.snapshot).toEqual((await read(stock)).snapshot);
      expect(withdrawn.snapshot.subjects[0]?.statements.map(({ property }) => property)).toEqual(['schema:wordCount']);

      // A native fact change can retire terms without appending a Subject revision.
      const changed = await admin.query(
        `INSERT INTO semantic.fact(route,subject_id,slot_id,log_seq,operation,kind,language,body,recorded_transaction_id)
         SELECT route,subject_id,slot_id,log_seq+1,'assert',kind,language,to_jsonb($3::text),recorded_transaction_id
         FROM semantic.current_term_fact WHERE route=$1 AND subject_id=$2 AND kind='label' AND language='en'
         ORDER BY log_seq DESC LIMIT 1`,
        [route, id, 'Changed Book title'],
      );
      expect(changed.rowCount).toBe(1);
      const revised = await read(source);
      expect(revised.termReads).toBe(1);
      expect(revised.snapshot).toEqual((await read(stock)).snapshot);
      expect(revised.snapshot.subjects[0]?.labels).toEqual([{ language: 'en', value: 'Changed Book title' }]);
    }
    let checkouts = 0;
    try {
      await expect(
        withQueryAccounting(
          {
            query: (_sql, _operands, dispatch) => dispatch(),
            async connection(dispatch) {
              const first = ++checkouts === 1;
              const value = await dispatch();
              if (first) {
                // Change the raw selection so the current work header and source position alone cannot prove absence.
                const added = await admin.query(
                  `INSERT INTO semantic.search_selected
                 (route, subject_id, slot_id, candidate_id, property, rank, ordinal, body, release,
                  revision, source, relation, compact, active, log_seq)
                 SELECT route, subject_id, $3, $4, 'schema:author', 'normal', 0, '{}', current_release,
                        1, NULL, true, true, true, 0
                 FROM semantic.subject WHERE route=$1 AND subject_id=$2`,
                  [route, id, slot, randomUUID()],
                );
                expect(added.rowCount).toBe(1);
              }
              return value;
            },
          },
          () => readCreditIndexSnapshot(source, home, [id]),
        ),
      ).rejects.toThrow('Credit index observation changed');
      expect(checkouts).toBe(shared.leases);
      let observed = false;
      await ports.subjectSource(pool, routeKey).read(
        home,
        [id],
        async (_client, observation) => {
          observed = true;
          expect(observation?.emptyBookCredit).toBeUndefined();
        },
        true,
      );
      expect(observed).toBe(true);
    } finally {
      await admin.query('DELETE FROM semantic.search_selected WHERE route=$1 AND subject_id=$2 AND slot_id=$3', [
        route,
        id,
        slot,
      ]);
    }
  },
);

test('native Book index cohort reads fallback credits without projecting that Book twice', async () => {
  const author = await person('Author outside the empty-credit cohort');
  const tag = (await ok('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Cohort admission tag' } }, 201)).subject
    .id;
  const book = {
    type: 'schema:Book',
    labels: { en: 'Book with exact cohort facets' },
    statements: {
      'schema:keywords': [statement('schema:keywords', tag)],
      'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
    },
  };
  const credited: string = (
    await ok(
      '/v1/subjects',
      {
        ...book,
        statements: { ...book.statements, 'schema:author': [statement('schema:author', author.id)] },
      },
      201,
    )
  ).subject.id;
  let key = randomUUID();
  while (subjectTarget(routeKey, accounts.editor, key).route >> 4 === subjectPartition(credited)) key = randomUUID();
  const clean: string = (await ok('/v1/subjects', book, 201, { 'idempotency-key': `"${key}"` })).subject.id;
  const ports = composeSearchNativePorts();
  const independent = createRatedSubjectSource(pool, routeKey, adapter, ports).source;
  const creditedStock = await readCreditIndexSnapshot(independent, subjectPartition(credited), [credited]);
  const cleanStock = await readCreditIndexSnapshot(independent, subjectPartition(clean), [clean]);
  expect(creditedStock.creditSearch?.get(credited)).toMatchObject({
    state: 'complete',
    names: [expect.objectContaining({ targetId: author.id })],
  });
  const { source } = createRatedSubjectSource(pool, routeKey, adapter, ports);
  const admit = createBookIndexSourceAdmission(source);
  const termRequests: { partition: unknown; ids: string[] }[] = [];
  const snapshots = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, operands, dispatch) {
        if (sql.includes("'term'::text AS entry_kind")) {
          const [partition, , requested] = operands;
          const ids = [credited, clean].filter((id) => String(requested).includes(id));
          termRequests.push({ partition, ids });
        }
        return dispatch();
      },
    },
    async () => {
      const withCredit = admit(subjectPartition(credited), credited);
      const withoutCredit = admit(subjectPartition(clean), clean);
      return Promise.all([withCredit.read(creditedStock.position), withoutCredit.read(cleanStock.position)]);
    },
  );
  expect(snapshots).toEqual([creditedStock, cleanStock]);
  expect(termRequests).toEqual([
    { partition: null, ids: [clean] },
    { partition: subjectPartition(credited), ids: [credited] },
  ]);
});

test('native Book index cohort keeps a rated sibling when a credit changes after opening', async () => {
  const tag = (await ok('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Cohort tag' } }, 201)).subject.id;
  const book = {
    type: 'schema:Book',
    labels: { en: 'A filtered publication original' },
    statements: {
      'schema:keywords': [statement('schema:keywords', tag)],
      'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
    },
  };
  const first: string = (await ok('/v1/subjects', book, 201)).subject.id;
  let nativeKey: string;
  do nativeKey = randomUUID();
  while (subjectTarget(routeKey, accounts.editor, nativeKey).route >> 4 === subjectPartition(first));
  const second: string = (await ok('/v1/subjects', book, 201, { 'idempotency-key': `"${nativeKey}"` })).subject.id;
  const route = routeOf(first)!;
  const siblingHome = subjectPartition(second);
  expect(siblingHome).not.toBe(subjectPartition(first));

  await admin.query(
    `INSERT INTO rating.public_figure
       (route, question_id, population_id, subject_id, count, mean, revision, as_of, position)
     SELECT $1, $2, $3, $4, 5, 6.5, 1, '2026-10-28T10:00:00Z', position
       FROM core.partition WHERE partition_no=$5`,
    [routeOf(second), STANDARD_QUESTION_ID, GLOBAL_CONTEXT, second, siblingHome],
  );
  const { source } = createRatedSubjectSource(pool, routeKey, adapter, composeSearchNativePorts());
  const stock = await readCreditIndexSnapshot(source, siblingHome, [second]);
  expect(stock.subjects[0]?.publicRating).toMatchObject({ mean: 6.5 });

  const slot = randomUUID();
  async function addCredit() {
    const changed = await admin.query(
      `INSERT INTO semantic.search_selected
       (route,subject_id,slot_id,candidate_id,property,rank,ordinal,body,release,
         revision,source,relation,compact,active,log_seq)
       SELECT route,subject_id,$3,$4,'schema:author','normal',0,'{}',current_release,
              1,NULL,true,true,true,0 FROM semantic.subject WHERE (route,subject_id)=($1,$2)`,
      [route, first, slot, randomUUID()],
    );
    expect(changed.rowCount).toBe(1);
  }
  const clear = () =>
    admin.query('DELETE FROM semantic.search_selected WHERE (route,subject_id,slot_id)=($1,$2,$3)', [
      route,
      first,
      slot,
    ]);
  let checkouts = 0;
  const queries: { sql: string; operands: readonly unknown[] }[] = [];
  try {
    const current = await withQueryAccounting(
      {
        query(sql, operands, dispatch) {
          queries.push({ sql, operands });
          return dispatch();
        },
        async connection(dispatch) {
          const opening = ++checkouts === 1;
          const result = await dispatch();
          if (opening) await withoutQueryAccounting(addCredit);
          return result;
        },
      },
      () => source.readBookIndexCohort!([first, second]),
    );
    expect(current).toEqual(new Map([[second, stock]]));
    const close = queries.findIndex(
      ({ sql }) => sql.includes('AS no_credit_keys') && sql.includes('AS has_base_release'),
    );
    expect(close).toBeGreaterThanOrEqual(0);
    const opening = queries.slice(0, close).findLastIndex(({ sql }) => sql.startsWith('BEGIN'));
    expect(opening).toBeGreaterThanOrEqual(0);
    expect(queries.slice(opening + 1).filter(({ sql }) => !/^(SET LOCAL|COMMIT)\b/.test(sql))).toEqual([
      queries[close]!,
    ]);
    expect(JSON.parse(String(queries[close]!.operands[0]))).toEqual(
      [first, second].map((id) => ({
        id,
        route: routeOf(id),
        home: subjectPartition(id),
        properties: expect.arrayContaining(['schema:author']),
      })),
    );
    expect(await adapter.confirmEmptyBookIndexCohort!(pool, new Map([[second, {}]]))).toEqual(new Set());
  } finally {
    await clear();
  }

  // The registered meter keeps the expanded reader. Exercise the ordinary
  // worker separately and change the selected credit after its opening commit.
  const ordinary = createPool(databaseUrl, { max: 1 });
  const local = createRatedSubjectSource(ordinary, routeKey, createCreditSearchSource(ordinary, routeKey)).source;
  const client = await ordinary.connect();
  const query = client.query;
  const probe = spyOn(client, 'query');
  client.release();
  const phases: string[] = [];
  let changed = false;
  probe.mockImplementation(function (this: typeof client, ...args: unknown[]) {
    const request = args[0] as { name?: string; text: string } | string;
    const text = typeof request === 'string' ? request : request.text;
    if (text.startsWith('BEGIN')) phases.push('begin');
    if (text === 'COMMIT') phases.push('commit');
    if (typeof request === 'object' && request.name) {
      if (request.name === 'semantic_search_book_opening_headers_v1') phases.push('opening');
      if (request.name === 'semantic_search_source_relation_headers_v1') phases.push('targets');
      if (request.name === 'semantic_empty_book_credit_close_v3') phases.push('credits');
    }
    const result = Reflect.apply(query, this, args);
    if (changed || text !== 'COMMIT') return result;
    changed = true;
    return Promise.resolve(result).then(async (reply) => {
      await addCredit();
      return reply;
    });
  } as typeof query);
  try {
    const accepted = await local.readBookIndexCohort!([first, second]);
    expect(accepted).toEqual(new Map([[second, stock]]));
    expect(phases).toEqual(['begin', 'opening', 'commit', 'targets', 'credits']);
  } finally {
    probe.mockRestore();
    await ordinary.end();
    await clear();
  }
});

test('both initial readers close one bounded live Book input and retain independent fallbacks', async () => {
  const tag = (await ok('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Initial Book input' } }, 201)).subject
    .id;
  const ids: string[] = [];
  const homes = new Set<number>([subjectPartition(tag)]);
  for (let member = 0; member < 4; member++) {
    let key: string;
    do key = randomUUID();
    while (homes.has(subjectTarget(routeKey, accounts.editor, key).route >> 4));
    const id: string = (
      await ok(
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: 'Initial Book ' + member, ja: '書誌 ' + member },
          statements: {
            'schema:keywords': [statement('schema:keywords', tag)],
            'schema:wordCount': [statement('schema:wordCount', { amount: '+100003', unit: '1' })],
          },
        },
        201,
        { 'idempotency-key': '"' + key + '"' },
      )
    ).subject.id;
    ids.push(id);
    homes.add(subjectPartition(id));
  }
  const first = ids[0]!;
  await admin.query(
    `INSERT INTO library.subject_listing
    (route,subject_id,public_collection_count,revision,updated_at,transaction_id)
    VALUES ($1,$2,7,1,now(),$3)`,
    [routeOf(first), first, randomUUID()],
  );
  const ordinary = createPool(databaseUrl, { max: 1 });
  const source = createRatedSubjectSource(ordinary, routeKey, createCreditSearchSource(ordinary, routeKey)).source;
  const listing = subjectListingSource(ordinary);
  const scalar = (id: string) => readCreditIndexSnapshot(source, subjectPartition(id), [id]);
  const references = await Promise.all(ids.map(scalar));
  const client = await ordinary.connect();
  const original = client.query;
  const probe = spyOn(client, 'query');
  client.release();
  const queries: string[] = [];
  let captures = 0;
  let onOpening: (() => Promise<void>) | undefined;
  probe.mockImplementation(function (this: typeof client, ...args: unknown[]) {
    const request = args[0] as string | { name?: string; text: string };
    const name = typeof request === 'object' ? request.name : undefined;
    queries.push(name ?? 'other');
    const result = Reflect.apply(original, this, args);
    if (name !== 'semantic_initial_book_opening_v1') return result;
    const hook = onOpening;
    onOpening = undefined;
    return Promise.resolve(result).then(async (reply) => {
      captures += (reply as unknown as { rowCount: number }).rowCount;
      await hook?.();
      return reply;
    });
  } as typeof original);
  const subject = createBookIndexSourceAdmission(source, ordinary, 'subject', listing);
  const discovery = createBookIndexSourceAdmission(source, ordinary, 'discovery', listing);
  const pair = async (members: string[]) => {
    const inputs = members.flatMap((id) => [subject, discovery].map((admit) => admit(subjectPartition(id), id)));
    const snapshots = await Promise.all(inputs.map((input) => input.read(0n)));
    return snapshots.map((snapshot, i) => ({ snapshot, counts: inputs[i]!.listing(snapshot) }));
  };
  const slot = randomUUID();
  const clear = () =>
    admin.query('DELETE FROM semantic.search_selected WHERE (route,subject_id,slot_id)=($1,$2,$3)', [
      routeOf(first),
      first,
      slot,
    ]);
  try {
    // Sibling tickets for the last home can arrive after the fourth distinct
    // home seals. Keep this comparison to two paired homes in one intake.
    const paired = await pair(ids.slice(0, 2));
    expect(captures).toBe(2);
    expect(queries).toContain('semantic_search_source_relation_headers_v1');
    expect(queries).toContain('semantic_empty_book_credit_close_v3');
    expect(queries).toContain('library_book_index_listings_v1');
    expect(queries.length).toBe(5);
    for (const [i, { snapshot, counts }] of paired.entries()) {
      expect(snapshot).toEqual(references[i >> 1]!);
      expect(counts).toEqual(new Map([[ids[i >> 1]!, i < 2 ? 7 : 0]]));
    }
    expect(paired[0]!.snapshot.subjects).not.toBe(paired[1]!.snapshot.subjects);
    const stock = new Map(ids.map((id, i) => [id, references[i]!]));
    const samples = [];
    for (const roster of [ids, [first]]) {
      const single = roster.length === 1;
      for (const compact of [false, true, true, false]) {
        const attempts = 8;
        const offset = queries.length;
        const before = captures;
        const cpu = process.cpuUsage();
        const start = performance.now();
        let answers;
        for (let n = 0; n < attempts; n++)
          answers =
            single && !compact
              ? new Map([[first, await scalar(first)]])
              : await source.readBookIndexCohort!(roster, compact ? true : undefined);
        const elapsed = performance.now() - start;
        const paid = process.cpuUsage(cpu);
        expect(answers).toEqual(single ? new Map([[first, stock.get(first)!]]) : stock);
        expect(captures - before).toBe(compact ? attempts * roster.length : 0);
        samples.push({
          width: roster.length,
          compact,
          attempts,
          elapsed: Math.round(elapsed * 10) / 10,
          processUs: paid.user + paid.system,
          calls: queries.length - offset,
        });
      }
    }
    console.info('Initial Book input samples', JSON.stringify(samples));
    // A copied listing must keep its own read. No count can be
    // inherited from another ticket or inferred from a missing reply.
    const wrapped = createBookIndexSourceAdmission(source, ordinary, 'discovery', { ...listing });
    const captured = captures;
    const independently = [subject, wrapped].map((admit) => admit(subjectPartition(first), first));
    const separate = await Promise.all(independently.map((ticket) => ticket.read(0n)));
    expect(separate).toEqual([references[0]!, references[0]!]);
    expect(independently.map((ticket, i) => ticket.listing(separate[i]!))).toEqual([undefined, undefined]);
    expect(captures).toBe(captured);
    // An added credit can leave the Subject revision and position unchanged.
    onOpening = async () => {
      await admin.query(
        `INSERT INTO semantic.search_selected
        (route,subject_id,slot_id,candidate_id,property,rank,ordinal,body,release,
        revision,source,relation,compact,active,log_seq)
        SELECT route,subject_id,$3,$4,'schema:author','normal',0,'{}',current_release,
          1,NULL,true,true,true,0 FROM semantic.subject WHERE (route,subject_id)=($1,$2)`,
        [routeOf(first), first, slot, randomUUID()],
      );
    };
    const changed = await source.readBookIndexCohort!(ids, true);
    expect(changed.has(first)).toBe(false);
    expect(changed.size).toBe(3);
    await clear();
    // A new head with the same release body invalidates the opening.
    // Activation is append-only. Leave the new head in this disposable store.
    onOpening = async () => {
      await admin.query(
        `INSERT INTO semantic.definition_activation(route,head,digest,recorded_transaction_id)
        SELECT 0,head+1,digest,$1 FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1`,
        [randomUUID()],
      );
    };
    const moved = await source.readBookIndexCohort!(ids, true);
    expect(moved.size).toBe(4);
    for (const snapshot of moved.values()) {
      expect(snapshot.subjects[0]?.completeBookKeywords).toBeUndefined();
      expect(snapshot.subjects[0]?.statements.map(({ property }) => property)).toEqual(['schema:wordCount']);
    }
    // Withdrawal after the opening must win even for a shared foreign tag.
    onOpening = async () => {
      await ok(`/v1/subjects/${tag}:hide`, { reason: 'Retire the original tag' });
    };
    const withdrawn = await source.readBookIndexCohort!(ids, true);
    expect(withdrawn.size).toBe(4);
    for (const id of ids) {
      expect(withdrawn.get(id)).toEqual(await scalar(id));
      expect(withdrawn.get(id)?.subjects[0]!.statements.map(({ property }) => property)).toEqual(['schema:wordCount']);
    }
    const rated = ids[1]!;
    await admin.query(
      `INSERT INTO rating.public_figure
         (route, question_id, population_id, subject_id, count, mean, revision, as_of, position)
       SELECT $1, $2, $3, $4, 5, 6.5, 1, now(), position
         FROM core.partition WHERE partition_no=$5`,
      [routeOf(rated), STANDARD_QUESTION_ID, GLOBAL_CONTEXT, rated, subjectPartition(rated)],
    );
    const ratedStock = await scalar(rated);
    expect(ratedStock.subjects[0]?.publicRating?.mean).toBe(6.5);
    const mixed = await pair([rated, first]);
    expect(mixed.slice(0, 2).map(({ snapshot }) => snapshot)).toEqual([ratedStock, ratedStock]);
    expect(mixed[2]!.counts).toEqual(new Map([[first, 7]]));
    // A real credit is undisclosed by the empty-credit observation. Both
    // consumers must acquire its own rated and attributed original instead.
    const author = await person('Credited outside the short input');
    const credited = (
      await ok(
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: 'Explicit creator' },
          statements: { 'schema:author': [statement('schema:author', author.id)] },
        },
        201,
      )
    ).subject.id;
    const creditedStock = await scalar(credited);
    expect(creditedStock.creditSearch?.get(credited)).toMatchObject({
      state: 'complete',
      names: [expect.objectContaining({ targetId: author.id })],
    });
    const creditedPair = await pair([credited]);
    expect(creditedPair.map(({ snapshot }) => snapshot)).toEqual([creditedStock, creditedStock]);
    await ok(`/v1/subjects/${author.id}:hide`, { reason: 'Withdraw the creator' });
    const concealed = await scalar(credited);
    expect(concealed.creditSearch?.get(credited)).toMatchObject({ state: 'complete', names: [] });
    expect((await pair([credited])).map(({ snapshot }) => snapshot)).toEqual([concealed, concealed]);
    await renamePerson(first, 'New direct label');
    const updated = await scalar(first);
    const before = captures;
    const after = await pair([first]);
    expect(captures).toBe(before);
    expect(after.map(({ snapshot }) => snapshot)).toEqual([updated, updated]);
  } finally {
    probe.mockRestore();
    await clear();
    await ordinary.end();
  }
});

test('native rated Source shares the Semantic position and keeps figures on the same snapshot', async () => {
  const { id } = (await ok('/v1/subjects', { type: 'schema:Book', labels: { en: 'Rated snapshot' } }, 201)).subject;
  const home = subjectPartition(id);
  const key = [routeOf(id), STANDARD_QUESTION_ID, GLOBAL_CONTEXT, id];
  const asOf = '2026-10-28T10:00:00.000Z';
  const opened = await admin.query<{ position: string }>(
    `INSERT INTO rating.public_figure
      (route, question_id, population_id, subject_id, count, mean, revision, as_of, position)
     SELECT $1, $2, $3, $4, 5, 6.5, 1, $6, position FROM core.partition WHERE partition_no = $5
     RETURNING position::text`,
    [...key, home, asOf],
  );
  const position = BigInt(opened.rows[0]!.position);

  const ports = composeSearchNativePorts();
  const rereadPosition: SearchNativePorts = {
    ...ports,
    subjectSource(...args) {
      const semantic = ports.subjectSource(...args);
      return {
        ...semantic,
        read(partition, ids, observe) {
          return semantic.read(partition, ids, observe && ((client) => observe(client)));
        },
      };
    },
  };
  const native = createRatedSubjectSource(pool, routeKey, undefined, ports).source;
  const control = createRatedSubjectSource(pool, routeKey, undefined, rereadPosition).source;

  async function read(source: typeof native, afterSubjectRead?: () => Promise<void>) {
    const statements: string[] = [];
    const snapshot = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          statements.push(sql);
          const value = await dispatch();
          if (afterSubjectRead && sql.includes('FROM semantic.search_subject subject')) {
            const interleave = afterSubjectRead;
            afterSubjectRead = undefined;
            await withoutQueryAccounting(interleave);
          }
          return value;
        },
      },
      () => source.read(home, [id]),
    );
    const positionQueries = statements.filter((sql) => sql.includes('FROM core.partition WHERE partition_no = $1'));
    return { snapshot, statements: statements.length, positionQueries: positionQueries.length };
  }

  const expected = await read(control);
  const held = await read(native, async () => {
    const changed = await runCommand(admin, { maintenance: true, partition: home }, async (tx) => {
      const update = await tx.query<{ position: string }>(
        `UPDATE rating.public_figure
         SET mean = 8, revision = 2, position = (SELECT position + 1 FROM core.partition WHERE partition_no = $5)
         WHERE route = $1 AND question_id = $2 AND population_id = $3 AND subject_id = $4
         RETURNING position::text`,
        [...key, home],
      );
      return {
        value: null,
        events: [
          {
            type: 'com.rezics.rating.public_figure.changed.v1',
            subject: id,
            data: {
              questionId: STANDARD_QUESTION_ID,
              populationId: GLOBAL_CONTEXT,
              subjectId: id,
              count: 5,
              mean: 8,
              score: null,
              m: null,
              C: null,
              priorEpoch: null,
              revision: '2',
              asOf,
              position: update.rows[0]!.position,
            },
          },
        ],
      };
    });
    expect(changed.position).toBe(position + 1n);
  });
  expect(held.snapshot).toEqual(expected.snapshot);
  expect(held.snapshot.position).toBe(position);
  expect(held.snapshot.subjects[0]?.publicRating).toMatchObject({ mean: 6.5, revision: '1' });
  expect(expected.positionQueries).toBe(1);
  expect(held.positionQueries).toBe(0);
  expect(expected.statements - held.statements).toBe(1);

  const fresh = await native.read(home, [id]);
  expect(fresh.position).toBe(position + 1n);
  expect(fresh.subjects[0]?.publicRating).toMatchObject({ mean: 8, revision: '2' });
});

test('a settled empty Book credit document agrees with publication after another Subject is written', async () => {
  const endpoint = process.env.OPENSEARCH_URL;
  if (!endpoint) throw new Error('OPENSEARCH_URL must name the native test service');
  const nativePorts = composeSearchNativePorts();
  createKernelRuntimeDefaults({ searchNativePorts: nativePorts, tokens, receiptKeys: testReceiptKeys() });
  const search = createOpenSearch(endpoint);
  const prefix = `book-credit-${randomUUID().slice(0, 8)}-`;
  const index = subjectIndexName(prefix, 1);
  await createSubjectIndex(search, prefix, 1);
  try {
    const { subject: series } = await ok(
      '/v1/subjects',
      { type: 'schema:BookSeries', labels: { en: 'Greywater' } },
      201,
    );
    const { subject: book } = await ok(
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: 'The Last Ferry' },
        statements: { 'wdt:P179': [statement('wdt:P179', series.id)] },
      },
      201,
    );
    const partition = subjectPartition(book.id);
    const credit = createKernelCreditSearchSource(pool, routeKey);
    const input = { pool, search, index, consumer: subjectConsumer(prefix, 1), listing: subjectListingSource(pool) };
    let wroteEdition = false;
    const writer = createSearchWriterGuard({
      ...input,
      source: createRatedSubjectSource(
        pool,
        routeKey,
        {
          ...credit,
          async projectEmptyForIndex(home, ids) {
            const projection = await credit.projectEmptyForIndex!(home, ids);
            if (!wroteEdition && ids.includes(book.id)) {
              expect(projection.get(book.id)).toEqual({ state: 'complete', names: [] });
              wroteEdition = true;
              // Write another Subject while the original empty Book credit observation is held.
              await ok(
                '/v1/subjects',
                {
                  type: 'bf:Instance',
                  labels: { en: 'First edition' },
                  statements: { 'schema:exampleOfWork': [statement('schema:exampleOfWork', book.id)] },
                },
                201,
              );
            }
            return projection;
          },
        },
        nativePorts,
      ).source,
    });
    await writer.write(partition, [book.id], 0n);
    expect(wroteEdition).toBe(true);

    const publication = createSearchWriterGuard({
      ...input,
      source: createRatedSubjectSource(pool, routeKey, credit, nativePorts).source,
    });
    const actions = await readSearchWriterGenerationActions(publication, partition, [book.id], 0n);
    expect(actions).toHaveLength(1);
    const expected = actions?.[0];
    if (expected?.op !== 'index') throw new Error('Expected a settled Book document');
    expect(expected.document).toMatchObject({ credit_search_complete: true, credited_names: [] });
    expect(await assertNativeGenerationActionsVisible(search, index, [expected])).toBe(1);
  } finally {
    await search.request('DELETE', `/${index}`);
  }
});

test('credit, name, concealment, merge and release changes invalidate the original observation', async () => {
  const author = await person('Original Author');
  const extra = await person('Added Author');
  const duplicate = await person('Duplicate Author');
  const work = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:VideoGame',
        labels: { en: 'Mutable credits' },
        statements: {
          'schema:author': [statement('schema:author', author.id), statement('schema:author', extra.id)],
        },
      },
      201,
    )
  ).subject as Record<string, any>;
  const first = await receiveCreditSearch(adapter, work.id);
  expect(first.state).toBe('complete');
  if (first.state !== 'complete') throw new Error('complete first projection');
  const original = first.names.find((name) => name.targetId === author.id)!;
  expect(await receiveCreditSearchMatch(adapter, first, original)).toBe('current');
  expect(first.names.some((name) => name.targetId === extra.id)).toBe(true);

  const extraStatement = authorOf(work, extra.id);
  await ok(`/v1/subjects/${work.id}/candidates/${extraStatement.id}:hide`, { reason: 'retired credit' });
  expect(await adapter.unchanged(work.id, first.observation)).toBe(false);
  expect(await receiveCreditSearchMatch(adapter, first, original)).toBe('changed');

  const afterHide = await receiveCreditSearch(adapter, work.id);
  expect(afterHide.state).toBe('complete');
  if (afterHide.state !== 'complete') throw new Error('complete after hide');
  expect(afterHide.names.every((name) => name.targetId !== extra.id)).toBe(true);
  await ok(`/v1/subjects/${work.id}/candidates/${extraStatement.id}:restore`, { reason: 'restored credit' });
  expect(await adapter.unchanged(work.id, afterHide.observation)).toBe(false);

  const afterAdd = await receiveCreditSearch(adapter, work.id);
  expect(afterAdd.state).toBe('complete');
  if (afterAdd.state !== 'complete') throw new Error('complete after restore');
  expect(afterAdd.names.some((name) => name.targetId === extra.id)).toBe(true);

  await renamePerson(author.id, 'Renamed Author');
  expect(await adapter.unchanged(work.id, afterAdd.observation)).toBe(false);
  const afterRename = await receiveCreditSearch(adapter, work.id);
  expect(afterRename.state).toBe('complete');
  if (afterRename.state !== 'complete') throw new Error('complete after rename');
  expect(afterRename.names.some((name) => name.name.value === 'Renamed Author')).toBe(true);
  expect(
    await receiveCreditSearchMatch(
      adapter,
      afterAdd,
      afterAdd.names.find((name) => name.targetId === author.id)!,
    ),
  ).toBe('changed');

  await ok(`/v1/subjects/${author.id}:hide`, { reason: 'concealed creator' });
  const concealed = await receiveCreditSearch(adapter, work.id);
  expect(concealed.state).toBe('complete');
  if (concealed.state !== 'complete') throw new Error('complete after creator concealment');
  expect(concealed.names.every((name) => name.targetId !== author.id)).toBe(true);

  // Pin the mapped-reader branch; subject visibility and terminal names still come from native reads.
  const nativeIdentityMappings = identityMappings.readIdentityMappings;
  const mappedIdentity = spyOn(identityMappings, 'readIdentityMappings').mockImplementation(async (readPool, ids) => {
    const mappings = await nativeIdentityMappings(readPool, ids);
    return mappings.map((mapping, index): (typeof mappings)[number] => {
      const original = ids[index];
      if (original === undefined) throw new Error('Native mapping has no corresponding requested identity');
      return original === author.id || original === extra.id
        ? { state: 'mapped', original, terminal: duplicate.id, epoch: 1n }
        : mapping;
    });
  });
  try {
    const mapped = await receiveCreditSearch(adapter, work.id);
    expect(mapped.state).toBe('complete');
    if (mapped.state !== 'complete') throw new Error('complete public mapped credit projection');
    // Both credits map to one visible terminal, but only the visible original may be retained in a witness.
    expect(mapped.names.map((name) => name.targetId)).toEqual([extra.id]);
    expect(mapped.names[0]!.name.value).toBe('Duplicate Author');
    expect(await receiveCreditSearchMatch(adapter, mapped, mapped.names[0]!)).toBe('current');
  } finally {
    mappedIdentity.mockRestore();
  }

  const survivor = extra.id < duplicate.id ? extra.id : duplicate.id;
  const redirected = extra.id < duplicate.id ? duplicate.id : extra.id;
  const access = realAccess.access({
    actions: new Map(ACTIONS.map((action) => [action, { anonymous: false }])),
  });
  const deadline = Date.now() + 30_000;
  const actor = await access.authenticate(realAccess.bearer('editor'), { pool, deadline });
  if (actor.kind !== 'account') throw new Error('editor');
  const mergeKey = randomUUID();
  await mergeSubjects(pool, {
    actor,
    subjects: [survivor, redirected],
    idempotencyKey: mergeKey,
    digest: createHash('sha256').update(mergeKey).digest(),
    release: { digest: bundledDigest, release: bundledRelease },
    authorization: await accessCommandAuthorization(
      access,
      actor,
      'subject:merge',
      { route: 0, id: GLOBAL_CONTEXT },
      { pool, deadline },
      () => new Error('Denied merge'),
    ),
    deadline,
  });
  expect(await adapter.unchanged(work.id, afterRename.observation)).toBe(false);

  const current = await adapter.current(
    { ...original, release: 'sha256:not-the-statement-release' },
    first.observation,
  );
  expect(current === false || current === 'unavailable').toBe(true);
});

test('fourth-page and name-coverage cases stay incomplete without dropping readiness', async () => {
  const crowded = await person('Crowded Names', {
    en: Array.from({ length: 16 }, (_, index) => `Alias ${index}`),
  });
  const named = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:VideoGame',
        labels: { en: 'Name overflow' },
        statements: { 'schema:author': [statement('schema:author', crowded.id)] },
      },
      201,
    )
  ).subject as Record<string, any>;
  const names = await receiveCreditSearch(adapter, named.id);
  expect(names.state).toBe('incomplete');
  expect(await ready(named.id)).toBe(true);

  const writer = await person('Page author');
  const paged = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:VideoGame',
        labels: { en: 'Four page credits' },
        statements: { 'schema:author': [statement('schema:author', writer.id)] },
      },
      201,
    )
  ).subject as Record<string, any>;
  const needed = CREDIT_SEARCH_LIMITS.pages * CREDIT_SEARCH_LIMITS.creditsPerPage + 1;
  const template = await admin.query(
    `SELECT property FROM semantic.search_selected WHERE subject_id = $1 AND active LIMIT 1`,
    [paged.id],
  );
  expect(template.rows).toHaveLength(1);
  expect(template.rows[0]!.property).toBe('schema:author');
  const inserted = await admin.query(
    `INSERT INTO semantic.search_selected (
       route, subject_id, slot_id, candidate_id, property, rank, ordinal, body, release, revision,
       source, relation, compact, active, log_seq
     )
     SELECT t.route, t.subject_id, gen_random_uuid(), gen_random_uuid(), t.property, t.rank, t.ordinal,
            t.body, t.release, t.revision, t.source, t.relation, true, true, t.log_seq
     FROM semantic.search_selected t
     CROSS JOIN generate_series(1, $2::integer)
     WHERE t.subject_id = $1::uuid AND t.active`,
    [paged.id, needed - 1],
  );
  expect(inserted.rowCount).toBe(needed - 1);
  const counted = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM semantic.search_selected WHERE subject_id = $1 AND active AND property = $2',
    [paged.id, 'schema:author'],
  );
  expect(counted.rows[0]!.n).toBe(needed);
  const home = await pool.query<{ route: number }>('SELECT route FROM semantic.subject WHERE subject_id = $1', [
    paged.id,
  ]);
  const mimic = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM semantic.search_selected
     WHERE route = $1 AND subject_id = $2 AND property = ANY($3::text[]) AND active
       AND route >= ($4::integer) * 16 AND route < ($4::integer + 1) * 16`,
    [home.rows[0]!.route, paged.id, ['schema:author'], home.rows[0]!.route >> 4],
  );
  expect(mimic.rows[0]!.n).toBe(needed);
  const page = await adapter.page({
    workId: paged.id,
    after: null,
    observation: null,
    limits: CREDIT_SEARCH_LIMITS,
  });
  expect(page.state, JSON.stringify(page)).toBe('current');
  if (page.state !== 'current') throw new Error('current first page');
  expect(page.next, `entries=${page.entries.length} mimic=${mimic.rows[0]!.n}`).toBeString();
  expect(page.entries).toHaveLength(CREDIT_SEARCH_LIMITS.creditsPerPage);
  // Each cursor resumes strictly after the last credit returned, so no credit is skipped at a page boundary.
  let cursor = page.next;
  for (let index = 1; index < CREDIT_SEARCH_LIMITS.pages; index++) {
    const later = await adapter.page({
      workId: paged.id,
      after: cursor,
      observation: page.observation,
      limits: CREDIT_SEARCH_LIMITS,
    });
    expect(later.state, JSON.stringify(later)).toBe('current');
    if (later.state !== 'current') throw new Error('current later page');
    expect(later.entries).toHaveLength(CREDIT_SEARCH_LIMITS.creditsPerPage);
    cursor = later.next;
  }
  expect(cursor, 'the fourth page leaves one credit unread').toBeString();
  const projection = await receiveCreditSearch(adapter, paged.id);
  expect(projection.state).toBe('incomplete');
  expect(await ready(paged.id)).toBe(true);
  // Exactly four full pages end the traversal: removing one selected credit lets the same subject complete.
  await admin.query(
    `DELETE FROM semantic.search_selected
     WHERE ctid = (SELECT ctid FROM semantic.search_selected
                   WHERE subject_id = $1 AND active AND property = 'schema:author' LIMIT 1)`,
    [paged.id],
  );
  const whole = await receiveCreditSearch(adapter, paged.id);
  expect(whole.state).toBe('complete');
  if (whole.state !== 'complete') throw new Error('complete fourth page');
  expect(whole.names).toHaveLength(CREDIT_SEARCH_LIMITS.pages * CREDIT_SEARCH_LIMITS.creditsPerPage);
}, 180_000);

test('qualifier and release changes after a page read invalidate the selected witness', async () => {
  const writer = await person('Revised writer');
  const work = (
    await ok(
      '/v1/subjects',
      {
        type: 'schema:VideoGame',
        labels: { en: 'Revised credit' },
        statements: {
          'schema:author': [
            statement('schema:author', writer.id, [
              { property: { id: 'wdt:P1932' }, value: value('Old romanisation') },
            ]),
          ],
        },
      },
      201,
    )
  ).subject as Record<string, any>;
  const first = await receiveCreditSearch(adapter, work.id);
  expect(first.state).toBe('complete');
  if (first.state !== 'complete') throw new Error('complete first projection');
  const matched = first.names[0]!;
  expect(matched.qualifiers).toEqual([{ property: 'wdt:P1932', value: 'Old romanisation' }]);
  expect(await receiveCreditSearchMatch(adapter, first, matched)).toBe('current');

  // A native revision rewrites the selected qualifier and re-stamps the statement under another release digest.
  const revisedRelease = `sha256:${'1'.repeat(64)}`;
  await admin.query(
    `UPDATE semantic.search_selected
     SET release = $2,
         body = jsonb_set(body, '{qualifiers}', (
           SELECT jsonb_agg(CASE WHEN q->>'property' = 'wdt:P1932'
                                 THEN jsonb_set(q, '{value,content}', to_jsonb('New romanisation'::text))
                                 ELSE q END)
           FROM jsonb_array_elements(body->'qualifiers') q))
     WHERE subject_id = $1 AND active AND property = 'schema:author'`,
    [work.id, revisedRelease],
  );
  expect(await receiveCreditSearchMatch(adapter, first, matched)).toBe('changed');

  const fresh = await receiveCreditSearch(adapter, work.id);
  expect(fresh.state).toBe('complete');
  if (fresh.state !== 'complete') throw new Error('complete fresh projection');
  const revised = fresh.names.find((name) => name.targetId === writer.id)!;
  expect(revised.release).toBe(revisedRelease);
  expect(revised.qualifiers).toEqual([{ property: 'wdt:P1932', value: 'New romanisation' }]);
  expect(await adapter.current(matched, fresh.observation)).toBe(false);
  expect(await adapter.current({ ...revised, qualifiers: matched.qualifiers }, fresh.observation)).toBe(false);
  expect(await adapter.current({ ...revised, release: matched.release }, fresh.observation)).toBe(false);
  expect(await adapter.current(revised, fresh.observation)).toBe(true);
});
