import { beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { CommandUnavailableError } from '../../src/access/unavailable.ts';
import { accessCommandAuthorization, type AccountActor, type Actor } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { adoptCandidates, decideCandidate, proposeStatement } from '../../src/semantic/candidates.ts';
import { contributionAuthorResource, deleteContribution } from '../../src/semantic/contribution-lifecycle.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { labelOrderKey } from '../../src/semantic/link-keys.ts';
import { moderateStatement } from '../../src/semantic/moderation.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import searchCandidateAnchors from '../../src/semantic/search-candidate-anchors.sql';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { createRealAccess } from './real-access.ts';
import { openSemanticTestDatabase } from './support/database.ts';

const { pool, admin } = openSemanticTestDatabase();
const source = subjectSource(pool);

const ACTIONS = [
  'subject:create',
  'subject:read',
  'statement:propose',
  'statement:delete',
  'context:accept',
  'context:adopt',
  'moderation:hide',
];
const accounts = { editor: '019a1b2c-3d4e-7f00-8a00-ed170e000071' };
const realAccess = await createRealAccess(admin, accounts, ACTIONS);
const access = realAccess.access({
  actions: new Map(ACTIONS.map((action) => [action, { anonymous: action === 'subject:read' }])),
});
const globalResource = { route: 0, id: GLOBAL_CONTEXT };
const ROUTE = 0x1710;
const deadline = () => Date.now() + 30_000;
beforeAll(async () => {
  for (const action of ACTIONS) await realAccess.grant(globalResource, 'editor', action);
  expect(await bootstrapRelease(pool, bundledRelease)).toBe(bundledDigest);
});

async function actor(): Promise<AccountActor> {
  const authenticated: Actor = await access.authenticate(realAccess.bearer('editor'), { pool, deadline: deadline() });
  if (authenticated.kind !== 'account') throw new TypeError('Visit fixture requires an account actor');
  return authenticated;
}
async function authorization(action: string, resource = globalResource) {
  return accessCommandAuthorization(
    access,
    await actor(),
    action,
    resource,
    { pool, deadline: deadline() },
    () => new Error(`Denied ${action}`),
  );
}
const digest = (seed: string) => createHash('sha256').update(seed).digest();
const GREGORIAN = 'http://www.wikidata.org/entity/Q1985727';
const statement = (property: string, content: unknown, extra: Record<string, unknown> = {}) => ({
  property: { id: property },
  value: { type: 'value', content },
  ...extra,
});
const sourced = (property: string, content: unknown) =>
  statement(property, content, {
    references: [{ parts: [statement('schema:url', `https://example.org/${content}`)] }],
  });

function statementId(subject: { statements: Record<string, { id: string }[] | undefined> }, property: string): string {
  const id = subject.statements[property]?.[0]?.id;
  if (!id) throw new Error(`${property} statement is missing`);
  return id;
}

async function created(item: unknown) {
  const target = { route: ROUTE, id: newId(ROUTE) };
  const key = randomUUID();
  const result = await createSubject(pool, {
    actor: await actor(),
    target,
    idempotencyKey: key,
    digest: digest(key),
    item,
    release: { digest: bundledDigest, release: bundledRelease },
    authorization: await authorization('subject:create'),
  });
  return result.subject;
}

async function propose(subject: string, content: string) {
  const key = randomUUID();
  return proposeStatement(pool, {
    subject,
    statement: sourced('schema:inLanguage', content),
    actor: await actor(),
    idempotencyKey: key,
    digest: digest(key),
    release: { digest: bundledDigest, release: bundledRelease },
    authorization: await authorization('statement:propose'),
    deadline: deadline(),
  });
}

async function slotHeads(subject: string) {
  const slots = await admin.query(
    `SELECT head, EXISTS (SELECT FROM semantic.search_selected WHERE route=$1 AND subject_id=$2) AS selected
     FROM semantic.search_selection_slot WHERE route=$1 AND subject_id=$2`,
    [routeOf(subject), subject],
  );
  return slots.rows;
}

test('the mounted source reads current selected nonrelation heads without obsolete history', async () => {
  const book = await created({
    type: 'schema:Book',
    labels: { en: 'Current heads', ja: '現在の見出し' },
    statements: {
      'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
      'schema:datePublished': [
        statement('schema:datePublished', { time: '+1905-01-01T00:00:00Z', precision: 11, calendarmodel: GREGORIAN }),
      ],
    },
  });
  const compactId = statementId(book, 'schema:inLanguage');
  const dateId = statementId(book, 'schema:datePublished');
  const partition = subjectPartition(book.id);
  expect(await slotHeads(book.id)).toEqual([]);

  const preferred = await propose(book.id, 'en');
  const competing = await propose(book.id, 'fr');
  for (const candidate of [preferred.candidate, competing.candidate]) {
    const key = randomUUID();
    await decideCandidate(pool, {
      subject: book.id,
      actor: await actor(),
      idempotencyKey: key,
      digest: digest(key),
      authorization: await authorization('context:accept'),
      deadline: deadline(),
      candidate,
      context: GLOBAL_CONTEXT,
      decision: 'accept',
      expectedHead: null,
    });
  }
  async function replaceLanguages(
    expectedHead: number,
    selection: { candidate: string; rank: 'preferred' | 'normal' }[],
  ) {
    const adoptKey = randomUUID();
    await adoptCandidates(pool, {
      subject: book.id,
      actor: await actor(),
      idempotencyKey: adoptKey,
      digest: digest(adoptKey),
      authorization: await authorization('context:adopt'),
      deadline: deadline(),
      context: GLOBAL_CONTEXT,
      property: 'schema:inLanguage',
      mode: 'replace',
      selection,
      expectedHead,
      release: { digest: bundledDigest, release: bundledRelease },
    });
  }
  await replaceLanguages(1, [
    { candidate: preferred.candidate, rank: 'preferred' },
    { candidate: competing.candidate, rank: 'normal' },
  ]);

  const neighbor = await created({
    type: 'schema:Book',
    labels: { en: 'Heavily edited neighbor' },
    statements: { 'schema:inLanguage': [statement('schema:inLanguage', 'de')] },
  });
  const neighborPartition = subjectPartition(neighbor.id);
  for (const language of ['it', 'pt', 'nl']) {
    const proposed = await propose(neighbor.id, language);
    const key = randomUUID();
    await moderateStatement(pool, {
      actor: await actor(),
      subject: neighbor.id,
      candidate: proposed.candidate,
      action: 'hide',
      body: { reason: 'obsolete draft' },
      idempotencyKey: key,
      digest: digest(key),
      authorization: await authorization('moderation:hide'),
      deadline: deadline(),
    });
  }

  await withReadTransaction(pool, async () => {
    const single = await source.readCandidateTerms!([book.id], deadline());
    const batch = await source.readCandidateTerms!([book.id, neighbor.id], deadline());
    const first = single?.get(partition)?.subjects[0];
    expect(first?.statements).toEqual(
      expect.arrayContaining([
        { property: 'schema:inLanguage', value: 'en', facet: { kind: 'code' } },
        { property: 'schema:inLanguage', value: 'fr', facet: { kind: 'code' } },
      ]),
    );
    expect(first).toEqual(batch?.get(partition)?.subjects.find((subject) => subject.id === book.id));
  });

  const snapshot = await source.read(partition, [book.id]);
  expect(snapshot.subjects[0]!.labels).toEqual(
    expect.arrayContaining([
      { language: 'en', value: 'Current heads' },
      { language: 'ja', value: '現在の見出し' },
    ]),
  );
  expect(snapshot.subjects[0]!.statements).toEqual(
    expect.arrayContaining([
      { property: 'schema:inLanguage', value: 'en', facet: { kind: 'code' } },
      { property: 'schema:inLanguage', value: 'fr', facet: { kind: 'code' } },
      {
        property: 'schema:datePublished',
        value: '+1905-01-01T00:00:00Z',
        facet: { kind: 'time', year: 1905, month: 1, day: 1 },
      },
    ]),
  );
  expect(snapshot.subjects[0]!.statements.filter((row) => row.property === 'schema:inLanguage')).toHaveLength(2);
  expect(JSON.stringify(snapshot.subjects)).not.toContain(compactId);

  if (neighborPartition === partition) {
    const mixed = await source.read(partition, [book.id, neighbor.id]);
    expect(mixed.subjects.find((row) => row.id === book.id)!.statements).toEqual(snapshot.subjects[0]!.statements);
    expect(mixed.subjects.find((row) => row.id === neighbor.id)!.statements).toEqual([
      { property: 'schema:inLanguage', value: 'de', facet: { kind: 'code' } },
    ]);
  }

  const retracted = await admin.query(
    `SELECT route, slot_id, recorded_transaction_id FROM semantic.fact
     WHERE route=$1 AND subject_id=$2 AND statement_id=$3::uuid AND operation='assert'`,
    [routeOf(book.id), book.id, dateId],
  );
  const dateFact = retracted.rows[0]!;
  await admin.query(
    `INSERT INTO semantic.fact (route, subject_id, slot_id, log_seq, operation, kind, property, statement_id, body, recorded_transaction_id, relation)
     VALUES ($1,$2,$3,3,'retract','statement',$4,$5,'{}'::jsonb,$6,false)`,
    [dateFact.route, book.id, dateFact.slot_id, 'schema:datePublished', dateId, dateFact.recorded_transaction_id],
  );
  const afterRetract = (await source.read(partition, [book.id])).subjects[0]!;
  expect(afterRetract.statements.map((row) => row.property).sort()).toEqual(['schema:inLanguage', 'schema:inLanguage']);

  await admin.query(
    `INSERT INTO semantic.fact (route, subject_id, slot_id, log_seq, operation, kind, property, statement_id, body, recorded_transaction_id, release, relation)
     VALUES ($1,$2,$3,2,'assert','statement',$4,$5,$6,$7,$8,false)`,
    [
      dateFact.route,
      book.id,
      dateFact.slot_id,
      'schema:datePublished',
      dateId,
      {
        rank: 'normal',
        value: { type: 'value', content: { time: '+1905-01-01T00:00:00Z', precision: 11, calendarmodel: GREGORIAN } },
      },
      dateFact.recorded_transaction_id,
      bundledDigest,
    ],
  );
  const afterLate = (await source.read(partition, [book.id])).subjects[0]!;
  expect(afterLate.statements.some((row) => row.property === 'schema:datePublished')).toBe(false);

  // Resume behind both live changes. Neither slot has a selected row to reject an older assertion.
  await replaceLanguages(2, []);
  const subjectKey = [routeOf(book.id), book.id];
  await admin.query(
    `UPDATE semantic.search_selection_state SET ready=false, phase='facts', after_slot=DEFAULT, after_seq=DEFAULT
     WHERE route=$1 AND subject_id=$2`,
    subjectKey,
  );
  await admin.query('DELETE FROM semantic.search_selected WHERE route=$1 AND subject_id=$2 AND NOT active', subjectKey);
  // Five statement facts, three Global adoptions and two phase transitions.
  for (let step = 0; step < 10; step++) {
    const fold = await admin.query('SELECT semantic.search_rebuild_one($1,$2) AS ready', subjectKey);
    expect(await slotHeads(book.id)).toEqual([{ head: 3, selected: false }]);
    expect(fold.rows[0]!.ready).toBe(step === 9);
  }
  expect((await source.read(partition, [book.id])).subjects[0]!.statements).toEqual([]);
});

test('candidate reads keep an empty home in the original snapshot and refuse its later owner move', async () => {
  const book = await created({
    type: 'schema:Book',
    labels: { en: 'Candidate owner snapshot' },
    statements: { 'schema:inLanguage': [statement('schema:inLanguage', 'en')] },
  });
  const home = subjectPartition(book.id);
  const missingHome = home + 1;
  const missing = newId(missingHome * 16);
  const empty = await source.read(missingHome, [missing]);
  expect(empty.subjects).toEqual([]);

  const keys = [missing, book.id];
  const anchors = await source.readAnchors!([...keys, book.id]);
  expect(anchors.get(missingHome)).toEqual(empty);
  expect(anchors.get(home)?.subjects.map(({ id }) => id)).toEqual([book.id]);

  const observer = observeSql(pool);
  const anchor = observer.hold({ statement: searchCandidateAnchors.sql }, 'after');
  const visit = source.readCandidateTerms!(keys, deadline());
  const movedTo = 'candidate-snapshot-owner';
  let moved = false;
  try {
    await Promise.race([
      anchor.entered,
      visit.then(() => {
        throw new Error('The candidate read finished before the owner move');
      }),
    ]);
    const update = await admin.query(
      "UPDATE core.partition SET write_state='moved',moved_to=$2 WHERE partition_no=$1 AND write_state='active'",
      [missingHome, movedTo],
    );
    moved = update.rowCount === 1;
    expect(moved).toBe(true);
    anchor.release();

    const captured = await visit;
    expect(captured?.get(missingHome)).toEqual(empty);
    expect(captured?.get(home)?.subjects[0]).toMatchObject({
      id: book.id,
      labels: [{ language: 'en', value: 'Candidate owner snapshot' }],
      statements: [{ property: 'schema:inLanguage', value: 'en', facet: { kind: 'code' } }],
    });
    const failure = { reason: 'moved', partition: missingHome, movedTo };
    await expect(source.readAnchors!(keys)).rejects.toMatchObject(failure);
    await expect(source.readCandidateTerms!(keys)).rejects.toMatchObject(failure);
  } finally {
    anchor.release();
    await Promise.allSettled([visit]);
    await observer.close();
    if (moved)
      await admin.query(
        "UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=$1 AND write_state='moved' AND moved_to=$2",
        [missingHome, movedTo],
      );
  }
});

test('lifecycle, disclosure, qualifier change and unreadied coverage stay distinct', async () => {
  const book = await created({
    type: 'schema:Book',
    labels: { en: 'Coverage book' },
    statements: {
      'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
      'schema:datePublished': [
        statement('schema:datePublished', { time: '+1905-01-01T00:00:00Z', precision: 11, calendarmodel: GREGORIAN }),
      ],
    },
  });
  const languageId = statementId(book, 'schema:inLanguage');
  const dateId = statementId(book, 'schema:datePublished');
  const partition = subjectPartition(book.id);
  const route = routeOf(book.id)!;
  const empty = await created({ type: 'schema:Book', labels: { en: 'Ready empty' } });

  const languageFact = (
    await admin.query(
      `SELECT slot_id, recorded_transaction_id, log_seq FROM semantic.fact
       WHERE route=$1 AND subject_id=$2 AND statement_id=$3::uuid AND operation='assert' ORDER BY log_seq DESC LIMIT 1`,
      [route, book.id, languageId],
    )
  ).rows[0]!;
  await admin.query(
    `INSERT INTO semantic.fact (route, subject_id, slot_id, log_seq, operation, kind, property, statement_id, body, recorded_transaction_id, release, relation)
     VALUES ($1,$2,$3,$4,'assert','statement','schema:inLanguage',$5,$6,$7,$8,false)`,
    [
      route,
      book.id,
      languageFact.slot_id,
      languageFact.log_seq + 1,
      languageId,
      {
        rank: 'normal',
        value: { type: 'value', content: 'ja' },
        qualifiers: [{ property: 'wdt:P1932', value: { type: 'value', content: '日本語' } }],
      },
      languageFact.recorded_transaction_id,
      bundledDigest,
    ],
  );
  const qualified = (await source.read(partition, [book.id])).subjects[0]!;
  expect(qualified.statements.find((row) => row.property === 'schema:inLanguage')).toEqual({
    property: 'schema:inLanguage',
    value: 'ja',
    facet: { kind: 'code' },
    qualifiers: [{ property: 'wdt:P1932', value: '日本語' }],
  });

  const changedFact = (
    await admin.query(
      `SELECT slot_id, recorded_transaction_id, log_seq FROM semantic.fact
       WHERE route=$1 AND subject_id=$2 AND statement_id=$3::uuid AND operation='assert' ORDER BY log_seq DESC LIMIT 1`,
      [route, book.id, languageId],
    )
  ).rows[0]!;
  await admin.query(
    `INSERT INTO semantic.fact (route, subject_id, slot_id, log_seq, operation, kind, property, statement_id, body, recorded_transaction_id, release, relation)
     VALUES ($1,$2,$3,$4,'assert','statement','schema:inLanguage',$5,$6,$7,$8,false)`,
    [
      route,
      book.id,
      changedFact.slot_id,
      changedFact.log_seq + 1,
      languageId,
      {
        rank: 'normal',
        value: { type: 'value', content: 'ja' },
        qualifiers: [{ property: 'wdt:P1932', value: { type: 'value', content: '改訂' } }],
      },
      changedFact.recorded_transaction_id,
      bundledDigest,
    ],
  );
  const changed = (await source.read(partition, [book.id])).subjects[0]!;
  expect(changed.statements.find((row) => row.property === 'schema:inLanguage')?.qualifiers).toEqual([
    { property: 'wdt:P1932', value: '改訂' },
  ]);

  const author = contributionAuthorResource(book.id, 1);
  await realAccess.grant(author, 'editor', 'statement:delete');
  await deleteContribution(pool, {
    subject: book.id,
    candidate: dateId,
    actor: await actor(),
    idempotencyKey: randomUUID(),
    authorization: await authorization('statement:delete', author),
    deadline: deadline(),
    routeKey: digest('current-visit'),
  });
  const afterDelete = (await source.read(partition, [book.id])).subjects[0]!;
  expect(afterDelete.statements.some((row) => row.property === 'schema:datePublished')).toBe(false);
  expect(afterDelete.statements.some((row) => row.property === 'schema:inLanguage')).toBe(true);

  // A proposal expands the compact assertion into the candidate addressed by disclosure.
  await propose(book.id, 'de');
  const contextId = newId(route);
  const revision = (
    await admin.query(
      `SELECT revision FROM semantic.revision WHERE route=$1 AND subject_id=$2 ORDER BY revision DESC LIMIT 1`,
      [route, book.id],
    )
  ).rows[0]!.revision as number;
  await admin.query(
    `INSERT INTO semantic.adoption (route, subject_id, slot_id, context_id, head, mode, selection, revision)
     VALUES ($1,$2,$3,$4,1,'suppress','[]'::jsonb,$5)`,
    [route, book.id, changedFact.slot_id, contextId, revision],
  );
  expect(
    (await source.read(partition, [book.id])).subjects[0]!.statements.some(
      (row) => row.property === 'schema:inLanguage',
    ),
  ).toBe(true);

  await admin.query(
    `INSERT INTO semantic.statement_disclosure
       (route, subject_id, candidate_id, target_id, property, disclosed, source_order_key, target_order_key)
     VALUES ($1,$2,$3,$2,'schema:inLanguage', false, $4, $4)`,
    [route, book.id, languageId, labelOrderKey({ en: 'Coverage book' })],
  );
  const withheld = (await source.read(partition, [book.id])).subjects[0]!;
  expect(withheld.statements.some((row) => row.property === 'schema:inLanguage')).toBe(false);

  const readyEmpty = await source.read(subjectPartition(empty.id), [empty.id]);
  expect(readyEmpty.subjects[0]!.statements).toEqual([]);
  expect(readyEmpty.subjects[0]!.labels).toEqual([{ language: 'en', value: 'Ready empty' }]);

  // An unadopted proposal expands an empty slot without installing a Global head.
  await propose(empty.id, 'de');
  expect(await slotHeads(empty.id)).toEqual([{ head: 0, selected: false }]);

  await admin.query(
    `UPDATE semantic.search_selection_state
        SET ready=false, phase='adoptions',
            after_slot='ffffffff-ffff-4fff-8000-ffffffffffff', after_seq=2147483647
      WHERE route=$1 AND subject_id=$2`,
    [route, book.id],
  );
  await expect(source.read(partition, [book.id])).rejects.toBeInstanceOf(CommandUnavailableError);
  const state = await admin.query(
    `SELECT ready FROM semantic.search_selection_state WHERE route=$1 AND subject_id=$2`,
    [route, book.id],
  );
  expect(state.rows[0]!.ready).toBe(true);
});
