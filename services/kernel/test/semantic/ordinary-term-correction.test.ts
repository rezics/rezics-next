import { revisionResource } from '../../src/semantic/authorship.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { createDeletionFixture } from './support/deletion-fixture.ts';
import { accountAgentId, ensureAccountAgent } from '../../src/semantic/index.ts';
import { patchTerms, termRevision } from '../../src/semantic/terms.ts';
import { readSemanticRecordSourceSet } from '../../src/semantic/record-source-set.ts';

const f = await createDeletionFixture();
beforeAll(f.setup);
afterAll(f.close);

async function patch(
  subject: string,
  revision: number,
  body: unknown,
  key = `"${randomUUID()}"`,
  persona: 'owner' | 'stranger' = 'owner',
) {
  const response = await f.kernel.handle(
    new Request(`http://kernel.test/v1/subjects/${subject}/terms`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${await f.bearer(f.accounts[persona], f.actions)}`,
        'content-type': 'application/json',
        'idempotency-key': key,
        'if-match': `"${revision}"`,
      },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, headers: response.headers, body: await response.json() };
}

test('term patch omission, null and alias replacement reuse native validation and strong revision syntax', () => {
  const current = { labels: { en: 'Book', ja: '本' }, descriptions: { en: 'Description' }, aliases: { en: ['Old'] } };
  const result = patchTerms(current, { labels: { ja: null, fr: 'Livre' }, aliases: { en: ['New'] } });
  expect(result.terms).toEqual({
    labels: { en: 'Book', fr: 'Livre' },
    descriptions: current.descriptions,
    aliases: { en: ['New'] },
  });
  expect(current.labels.ja).toBe('本');
  expect(() => patchTerms(current, { labels: { en: null, ja: null } })).toThrow();
  expect(() => patchTerms(current, { descriptions: { INVALID: null } })).toThrow();
  expect(() => patchTerms(current, { aliases: { en: ['Duplicate', 'Duplicate'] } })).toThrow();
  expect(() => patchTerms(current, { type: 'schema:Person' })).toThrow();
  for (const tag of [undefined, '*', '1', 'W/"1"', '"1", "2"', '"0"', '"2147483648"'])
    expect(() => termRevision(tag)).toThrow();
  expect(termRevision('"12"')).toBe(12);
});

test('Ordinary multilingual term correction and safe change explanation connect the catalogue editor back to the real reader', async () => {
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'schema:Book',
    labels: { en: 'Book', ja: '本' },
    descriptions: { en: 'Description' },
    aliases: { en: ['Old'] },
  });
  f.status(created, 201);
  const subject = created.body.subject.id as string;
  const key = `"${randomUUID()}"`;
  const body = { labels: { ja: null, fr: 'Livre' }, aliases: { en: ['New', 'Another'] } };
  const changed = await patch(subject, 1, body, key);
  expect(changed.status, JSON.stringify(changed.body)).toBe(200);
  expect(changed.body).toEqual({ subject, revision: 2 });
  expect(changed.headers.get('etag')).toBe('"2"');
  expect(changed.headers.get('rezics-session-token')).toBeTruthy();
  await f.caughtUp(subject);
  const read = async () => {
    const result = await f.call('GET', `/v1/subjects/${subject}`, 'owner');
    f.status(result, 200);
    return result.body;
  };
  const { subject: current, summary } = await read();
  expect(summary.description).toEqual({ language: 'en', value: 'Description' });
  expect(current).toMatchObject({
    revision: 2,
    type: 'schema:Book',
    labels: { en: 'Book', fr: 'Livre' },
    descriptions: { en: 'Description' },
    aliases: { en: ['New', 'Another'] },
  });
  expect(current.labels).not.toHaveProperty('ja');
  expect((await patch(subject, 1, { descriptions: { en: null } })).status).toBe(412);
  const custody = async () =>
    (
      await f.admin.query(
        `SELECT
          (SELECT count(*)::int FROM core.outbox WHERE partition_no=$1 AND subject=$2) AS events,
          (SELECT count(*)::int FROM core.history_locator
           WHERE partition_no=$1 AND account_id=$3 AND artifact_type='command-receipt/v1') AS receipts`,
        [partitionOf(routeOf(subject)!), subject, f.accounts.owner],
      )
    ).rows[0];
  const beforeNoEffect = await custody();
  const beforeRevisions = await f.revisions(subject);
  const unchangedKey = `"${randomUUID()}"`;
  const unchanged = await patch(subject, 2, {}, unchangedKey);
  f.status(unchanged, 200);
  expect(unchanged.body).toEqual({ subject, revision: 2 });
  expect(unchanged.headers.get('etag')).toBe('"2"');
  expect(await custody()).toEqual({ ...beforeNoEffect, receipts: beforeNoEffect.receipts + 1 });
  expect(await f.revisions(subject)).toEqual(beforeRevisions);
  expect((await patch(subject, 2, { descriptions: { en: null } })).body).toEqual({ subject, revision: 3 });
  const beforeReplay = await custody();
  const unchangedReplay = await patch(subject, 2, {}, unchangedKey);
  expect([unchangedReplay.status, unchangedReplay.body]).toEqual([200, unchanged.body]);
  expect(await custody()).toEqual(beforeReplay);
  const replay = await patch(subject, 1, body, key);
  expect([replay.status, replay.body]).toEqual([200, { subject, revision: 2 }]);
  expect((await patch(subject, 1, { labels: { en: 'Conflict' } }, key)).status).toBe(422);
  await f.caughtUp(subject);
  const removed = await read();
  expect(removed.subject.revision).toBe(3);
  expect(removed.summary).not.toHaveProperty('description');
  const detail = await f.call('GET', `/v1/subjects/${subject}/revisions/2`, 'owner');
  f.status(detail, 200);
  expect(detail.body.change).toEqual({
    kind: 'terms',
    fields: [
      { field: 'labels', languages: ['fr', 'ja'] },
      { field: 'aliases', languages: ['en'] },
    ],
  });
  await f.real.revoke({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'statement:propose');
  try {
    expect((await patch(subject, 2, {}, unchangedKey)).status).toBe(403);
    expect(await custody()).toEqual(beforeReplay);
  } finally {
    await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'statement:propose');
  }
});

test('term correction conceals nonvisible subjects, rejects derived Account terms and reauthorizes replay', async () => {
  const subject = await f.person();
  const key = `"${randomUUID()}"`;
  const body = { labels: { en: 'Corrected' } };
  expect((await patch(subject, 1, body, key)).status).toBe(200);
  expect((await patch(subject, 2, body, undefined, 'stranger')).status).toBe(403);
  await ensureAccountAgent(f.pool, { account: f.accounts.owner, kind: 'person', name: 'Account name' });
  expect(
    (await patch(accountAgentId(f.accounts.owner), 1, { descriptions: { en: 'Not ordinary terms' } })).status,
  ).toBe(403);
  const hidden = await f.call('POST', `/v1/subjects/${subject}:takedown`, 'platform', {
    notice: { complaint: 'Subject removal', received_at: f.clock().toISOString(), scope: '/' },
  });
  f.status(hidden, 200);
  expect((await patch(subject, 1, body, key)).status).toBe(404);
  expect((await patch(newId(21000), 1, body)).status).toBe(404);
});

test('The real terms PATCH command updates multilingual current terms and safe revision explanation atomically with native authorship and publication while preserving current permission provenance and replay', async () => {
  const subject = await f.person();
  const key = `"${randomUUID()}"`;
  const body = {
    labels: { en: 'A correction', fr: 'Correction' },
    descriptions: { fr: 'Description' },
    aliases: { fr: ['Alias'] },
  };
  const changed = await patch(subject, 1, body, key);
  expect(changed.status, JSON.stringify(changed.body)).toBe(200);
  expect(changed.body).toEqual({ subject, revision: 2 });
  const route = routeOf(subject)!;
  const anchor = revisionResource(subject, 2);
  const authorship = await f.admin.query(
    `SELECT i.creator_id::text,g.subject_id::text,g.grant_role FROM access.resource_initialization i
     JOIN access.resource_role_grant g USING(route,resource_id) WHERE i.route=$1 AND i.resource_id=$2`,
    [route, anchor.id],
  );
  expect(authorship.rows).toEqual([
    { creator_id: f.accounts.owner, subject_id: f.accounts.owner, grant_role: 'semantic.revision.author' },
  ]);
  const points = () =>
    f.admin.query(
      `SELECT r.revision,r.kind,r.term_changes,
       (SELECT count(*)::int FROM semantic.subject_page_change c WHERE c.route=r.route AND c.subject_id=r.subject_id
        AND starts_with(c.change_id, r.recorded_transaction_id::text || ':')) AS published
     FROM semantic.revision r WHERE r.route=$1 AND r.subject_id=$2 ORDER BY revision`,
      [route, subject],
    );
  const before = (await points()).rows;
  expect(before[1]).toMatchObject({ revision: 2, kind: 'terms', published: 2 });
  const detail = await f.call('GET', `/v1/subjects/${subject}/revisions/2`, 'owner');
  f.status(detail, 200);
  expect(detail.body.change).toEqual({ kind: 'terms', fields: before[1]!.term_changes });
  expect(JSON.stringify(detail.body)).not.toContain('A correction');
  const page = await f.call('GET', `/v1/subjects/${subject}/revisions?limit=1`, 'owner');
  f.status(page, 200);
  expect(page.body.revisions).toEqual([
    { revision: 2, kind: 'terms', release: expect.any(String), source: null, terms: detail.body.change.fields },
  ]);
  expect(page.body.next).toEqual(expect.any(String));
  await f.caughtUp(subject);
  expect(await f.current(subject)).toMatchObject({
    revision: 2,
    labels: { en: 'A correction', fr: 'Correction' },
    aliases: { fr: ['Alias'] },
  });
  expect((await patch(subject, 2, { aliases: { de: [] } })).body).toEqual({ subject, revision: 2 });
  expect((await patch(subject, 2, { labels: { en: null, fr: null } })).status).toBe(400);
  expect((await points()).rows).toEqual(before);
  expect((await patch(subject, 1, body, key)).body).toEqual(changed.body);
  expect((await points()).rows).toEqual(before);
  await f.real.revoke({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'statement:propose');
  try {
    expect((await patch(subject, 1, body, key)).status).toBe(403);
    expect((await patch(subject, 2, body)).status).toBe(403);
    expect((await points()).rows).toEqual(before);
  } finally {
    await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'statement:propose');
  }
});

async function termSourceSets(subject: string) {
  return (
    await f.admin.query(
      `SELECT r.revision AS subject_revision,r.recorded_transaction_id::text,
        s.partition_no,s.transaction_id::text,s.incarnation,s.sealed,s.digest,s.members
       FROM semantic.revision r JOIN semantic.record_source_set s
         ON s.partition_no=r.route/16 AND s.transaction_id=r.recorded_transaction_id
       WHERE r.route=$1 AND r.subject_id=$2 ORDER BY r.revision`,
      [routeOf(subject), subject],
    )
  ).rows;
}

async function termSourceMembers(subject: string, revision: number) {
  const sets = (await termSourceSets(subject)).filter((row) => row.subject_revision === revision);
  expect(sets).toHaveLength(1);
  const set = sets[0]!;
  expect(set.transaction_id).toBe(set.recorded_transaction_id);
  expect(set.sealed).toBe(true);
  const members = (
    await f.admin.query(
      `SELECT kind,subject_id::text,candidate_id::text,document_id::text,source_revision,field,language,source_key
       FROM semantic.record_source_set_member WHERE partition_no=$1 AND transaction_id=$2 ORDER BY source_key`,
      [set.partition_no, set.transaction_id],
    )
  ).rows;
  expect(set.digest).toBe(
    createHash('sha256')
      .update(members.map((row) => row.source_key).join('\n'))
      .digest('hex'),
  );
  for (const row of members) {
    expect(row).toMatchObject({ kind: 'terms', subject_id: subject, candidate_id: null, document_id: null });
    expect(row.source_key).toBe(JSON.stringify(['terms', subject, row.source_revision, row.field, row.language]));
  }
  const locator = { partition: set.partition_no, transactionId: set.transaction_id, incarnation: set.incarnation };
  expect(await readSemanticRecordSourceSet({ pool: f.pool }, locator, { deadline: Date.now() + 30_000 })).toEqual({
    locator,
    digest: set.digest,
    members: set.members,
  });
  return { set, members: members.map(({ source_revision, field, language }) => [source_revision, field, language]) };
}

test('The mounted native terms write enrolls exact old and current field-language original sources in its one sealed command SourceSet before History serialization without changing CAS replay no-op or publication', async () => {
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'schema:Book',
    labels: { en: 'Original', ja: '元' },
    descriptions: { en: 'Unchanged' },
    aliases: { en: ['First', 'Second'] },
  });
  f.status(created, 201);
  const subject = created.body.subject.id as string;
  const key = `"${randomUUID()}"`;
  const body = { labels: { en: 'Corrected', fr: 'Livre', ja: null }, aliases: { en: ['Third', 'Fourth'] } };
  // Final rows alone hide intermediate null names, repeated alias upserts
  // and discarded Source allocations. Observe this correction after birth.
  await f.admin.query(`
    CREATE TABLE public.term_edit_writes(subject_id uuid, relation text, prior text, current_name text);
    CREATE FUNCTION public.observe_term_edit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO public.term_edit_writes VALUES
        (NEW.subject_id,TG_TABLE_NAME,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD)->>'canonical_name' END,
         to_jsonb(NEW)->>'canonical_name');
      RETURN NEW;
    END $$;
    CREATE TRIGGER observe_term_edit AFTER UPDATE ON semantic.subject
      FOR EACH ROW EXECUTE FUNCTION public.observe_term_edit();
    CREATE TRIGGER observe_term_edit AFTER INSERT OR UPDATE ON semantic.term_head
      FOR EACH ROW EXECUTE FUNCTION public.observe_term_edit();
    CREATE TRIGGER observe_term_edit BEFORE INSERT ON semantic.record_source_set_member
      FOR EACH ROW EXECUTE FUNCTION public.observe_term_edit();
  `);
  try {
    expect((await patch(subject, 1, body, key)).status).toBe(200);
    const writes = await f.admin.query(
      `SELECT relation,prior,current_name,count(*)::int AS writes FROM public.term_edit_writes
       WHERE subject_id=$1 GROUP BY relation,prior,current_name ORDER BY relation`,
      [subject],
    );
    expect(writes.rows).toEqual([
      { relation: 'record_source_set_member', prior: null, current_name: null, writes: 6 },
      { relation: 'subject', prior: 'Original', current_name: 'Corrected', writes: 1 },
      { relation: 'term_head', prior: null, current_name: null, writes: 4 },
    ]);
  } finally {
    await f.admin.query(`
      DROP TRIGGER observe_term_edit ON semantic.record_source_set_member;
      DROP TRIGGER observe_term_edit ON semantic.term_head;
      DROP TRIGGER observe_term_edit ON semantic.subject;
      DROP FUNCTION public.observe_term_edit();
      DROP TABLE public.term_edit_writes;
    `);
  }
  const enrolled = await termSourceMembers(subject, 2);
  expect(enrolled.set.members).toBe(4);
  // An alias array is one unit. Deletion keeps only the actual original support.
  expect(enrolled.members).toEqual([
    [1, 'aliases', 'en'],
    [1, 'labels', 'en'],
    [1, 'labels', 'ja'],
    [2, 'aliases', 'en'],
    [2, 'labels', 'en'],
    [2, 'labels', 'fr'],
  ]);
  const before = await termSourceSets(subject);
  expect((await patch(subject, 1, body, key)).body).toEqual({ subject, revision: 2 });
  expect((await patch(subject, 2, body)).body).toEqual({ subject, revision: 2 });
  expect((await patch(subject, 1, { labels: { en: 'Stale' } })).status).toBe(412);
  expect(await termSourceSets(subject)).toEqual(before);
  expect(await termSourceMembers(subject, 2)).toEqual(enrolled);
  await expect(
    f.admin.query('UPDATE semantic.record_source_set SET digest=$3 WHERE partition_no=$1 AND transaction_id=$2', [
      enrolled.set.partition_no,
      enrolled.set.transaction_id,
      '0'.repeat(64),
    ]),
  ).rejects.toThrow('Immutable Semantic record source set');
  await f.caughtUp(subject);
  expect(await f.current(subject)).toMatchObject({ revision: 2, labels: { en: 'Corrected', fr: 'Livre' } });
  const published = await f.admin.query(
    `SELECT component_kind, component_key, (before_state->>'shown')::boolean AS was_shown,
        (after_state->>'shown')::boolean AS shown
     FROM semantic.subject_page_change
     WHERE route=$1 AND subject_id=$2 AND starts_with(change_id, $3 || ':')
     ORDER BY component_kind, component_key`,
    [routeOf(subject), subject, enrolled.set.transaction_id],
  );
  expect(published.rows).toEqual([
    { component_kind: 'label', component_key: 'en', was_shown: true, shown: true },
    { component_kind: 'label', component_key: 'fr', was_shown: false, shown: true },
    { component_kind: 'label', component_key: 'ja', was_shown: true, shown: false },
  ]);
});

test('native terms deletion and restoration retain the real original imported field support without inventing a deleted payload', async () => {
  await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'subject:batch_write');
  const source = {
    source: 'openlibrary',
    external_id: `OL${randomUUID()}W`,
    record_revision: '1',
    digest: 'c'.repeat(64),
    converter_revision: 'openlibrary@1',
    field_group: 'facts',
  };
  const response = await f.kernel.handle(
    new Request('http://kernel.test/v1/subjects:batchWrite', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await f.bearer(f.accounts.owner, [...f.actions, 'subject:batch_write'])}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        commands: [
          {
            op: 'create',
            key: randomUUID(),
            source,
            subject: {
              type: 'schema:Book',
              labels: { en: 'Imported' },
              aliases: { fr: ['Import alias', 'Other alias'] },
            },
          },
        ],
      }),
    }),
  );
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(200);
  expect(result.results[0].status, JSON.stringify(result)).toBe(201);
  const subject = result.results[0].value.id as string;
  expect((await patch(subject, 1, { aliases: { fr: ['Correction'] } })).status).toBe(200);
  expect((await termSourceMembers(subject, 2)).members).toEqual([
    [1, 'aliases', 'fr'],
    [2, 'aliases', 'fr'],
  ]);
  expect((await patch(subject, 2, { aliases: { fr: null } })).status).toBe(200);
  expect((await termSourceMembers(subject, 3)).members).toEqual([[1, 'aliases', 'fr']]);
  expect((await patch(subject, 3, { aliases: { fr: ['Restored'] } })).status).toBe(200);
  expect((await termSourceMembers(subject, 4)).members).toEqual([
    [1, 'aliases', 'fr'],
    [4, 'aliases', 'fr'],
  ]);
  expect(
    (
      await f.admin.query(
        'SELECT term_support FROM semantic.revision WHERE route=$1 AND subject_id=$2 AND revision=4',
        [routeOf(subject), subject],
      )
    ).rows,
  ).toEqual([{ term_support: [1] }]);
  expect((await patch(subject, 4, { descriptions: { fr: 'Local description' } })).status).toBe(200);
  const path = `/v1/subjects/${subject}/revisions`;
  const page = await f.call('GET', path, 'owner');
  f.status(page, 200);
  expect(page.body.revisions[1]).toMatchObject({ revision: 4, terms: [{ field: 'aliases', languages: ['fr'] }] });
  await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'platform', 'source_fence:takedown');
  f.status(
    await f.call('POST', '/v1/sourceFences:takedown', 'platform', {
      source: source.source,
      externalId: source.external_id,
      fieldGroup: 'facts',
      reason: 'Provider revoked',
    }),
    200,
  );
  f.status(await f.call('GET', `${path}/4`, 'owner'), 404);
  const withdrawn = await f.call('GET', path, 'owner');
  f.status(withdrawn, 200);
  expect(
    withdrawn.body.revisions.map((row: { revision: number; terms?: unknown }) => [row.revision, row.terms]),
  ).toEqual([
    [5, [{ field: 'descriptions', languages: ['fr'] }]],
    [4, undefined],
    [3, undefined],
    [2, undefined],
    [1, undefined],
  ]);
});

test('term corrections count changed field-language pairs independently of resulting facts', async () => {
  const entries = (prefix: string, count: number, value: string | null) =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}-x-${i}`, value]));
  const labels = { en: 'Book' };
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'schema:Book',
    labels,
    descriptions: entries('en', 256, 'Old'),
    aliases: { en: ['First', 'Second'] },
  });
  f.status(created, 201);
  const subject = created.body.subject.id as string;
  const before = await termSourceSets(subject);
  const aliases = { en: ['Second', 'First'], ja: [] };
  const correction = (count: number) => ({
    labels,
    descriptions: { ...entries('en', 256, null), ...entries('fr', count, 'New') },
    aliases,
  });
  const overflow = await patch(subject, 1, correction(256));
  f.status(overflow, 400);
  expect(overflow.body).toMatchObject({
    code: 'invalid_request',
    errors: [{ pointer: '/aliases/en', code: 'out_of_range' }],
    detail: expect.stringMatching(/513.*512/),
  });
  expect(await termSourceSets(subject)).toEqual(before);
  expect(await f.revisions(subject)).toEqual([{ revision: 1, kind: 'create' }]);

  const atLimit = await patch(subject, 1, correction(255));
  f.status(atLimit, 200);
  expect(atLimit.body).toEqual({ subject, revision: 2 });
  const below = await patch(subject, 2, {
    descriptions: { ...entries('fr', 255, null), ...entries('en', 256, 'Old') },
    aliases,
  });
  f.status(below, 200);
  expect(await f.revisions(subject)).toEqual([
    { revision: 1, kind: 'create' },
    { revision: 2, kind: 'terms' },
    { revision: 3, kind: 'terms' },
  ]);
});

test('a native term fact-bound failure rolls back the command SourceSet allocation with its revision and publication', async () => {
  const languages = ['en', 'fr', 'de', 'es', 'it', 'ja', 'ko', 'zh', 'pt', 'ru', 'ar', 'nl', 'sv', 'pl', 'fi', 'da'];
  const aliases = Object.fromEntries(
    languages.map((language, index) => [
      language,
      Array.from({ length: index === 15 ? 30 : 32 }, (_, n) => `Alias ${language} ${n}`),
    ]),
  );
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'schema:Book',
    labels: { en: 'Full' },
    aliases,
    statements: { 'schema:url': [f.cited('schema:url', 'https://example.test/full')] },
  });
  f.status(created, 201);
  const subject = created.body.subject.id as string;
  const snapshot = async () =>
    (
      await f.admin.query(
        `SELECT s.current_facts, p.change_position,
          (SELECT count(*)::int FROM core.outbox WHERE partition_no=s.route/16 AND subject=s.subject_id::text) AS events
         FROM semantic.subject s JOIN semantic.subject_page_publication p USING (route, subject_id)
         WHERE s.route=$1 AND s.subject_id=$2`,
        [routeOf(subject), subject],
      )
    ).rows;
  const before = await termSourceSets(subject);
  const beforePublication = await snapshot();
  expect(beforePublication).toMatchObject([{ current_facts: 512 }]);
  const overflow = await patch(subject, 1, {
    labels: { en: 'Would publish' },
    descriptions: { en: 'Exceeds the native fact cap' },
  });
  f.status(overflow, 400);
  expect(await snapshot()).toEqual(beforePublication);
  expect(await termSourceSets(subject)).toEqual(before);
  expect(await f.revisions(subject)).toEqual([{ revision: 1, kind: 'create' }]);
  expect(
    (
      await f.admin.query(
        `SELECT count(*)::int n FROM semantic.record_source_set s
     WHERE s.partition_no=$1 AND NOT EXISTS (
       SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=s.partition_no AND b.transaction_id=s.transaction_id)`,
        [Math.floor(routeOf(subject)! / 16)],
      )
    ).rows,
  ).toEqual([{ n: 0 }]);
});

test('a normalized label change reorders both name projections, preserves author position and emits no duplicate walk', async () => {
  const person = await f.person('One author');
  const concept = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'skos:Concept',
    labels: { en: 'Initial tag' },
  });
  f.status(concept, 201);
  const tag = concept.body.subject.id as string;
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'schema:Book',
    labels: { en: 'Initial book' },
    statements: {
      'schema:keywords': [f.snak('schema:keywords', tag)],
      'schema:author': [f.snak('schema:author', person)],
    },
  });
  f.status(created, 201);
  const book = created.body.subject.id as string;
  await f.caughtUp(book);
  const pairs = async () =>
    (
      await f.admin.query(
        `SELECT o.outbound_order,o.order_key AS forward,o.source_order_key AS holder,i.order_key AS inverse
     FROM semantic.outbound_link o
     JOIN semantic.inbound_link i ON (i.subject_id,i.context_id,i.property,i.source_subject_id,i.statement_id,i.filter_value)
       =(o.target_subject_id,o.context_id,o.property,o.subject_id,o.statement_id,o.filter_value)
     WHERE o.route=$1 AND o.subject_id=$2 AND o.present AND i.present ORDER BY o.property`,
        [routeOf(book), book],
      )
    ).rows;
  const keys = async (id: string) =>
    (
      await f.admin.query(
        `SELECT data FROM core.outbox WHERE partition_no=$1 AND subject=$2
       AND type='com.rezics.semantic.links.keys-changed.v1' ORDER BY position,event_seq`,
        [partitionOf(routeOf(id)!), id],
      )
    ).rows.map((row) => row.data);
  const initial = await pairs();
  expect(initial).toHaveLength(2);
  expect(initial[0].outbound_order).toBe('position');
  expect(initial[1]).toEqual({
    outbound_order: 'name',
    forward: '0initial tag',
    holder: '0initial book',
    inverse: '0initial book',
  });
  const request = {
    labels: { en: 'Updated book', fr: 'Livre' },
    descriptions: { en: 'Change' },
    aliases: { en: ['One'] },
  };
  const key = `"${randomUUID()}"`;
  f.status(await patch(book, 1, request, key), 200);
  f.status(await patch(tag, 1, { labels: { en: 'Updated tag' } }), 200);
  f.status(await patch(person, 1, { labels: { en: 'Changed author' } }), 200);
  for (const subject of [book, tag, person]) {
    expect(await keys(subject)).toEqual(
      ['holder', 'target'].map((direction) => ({
        subject,
        direction,
        cause: 'name',
        revision: 2,
        security_revision: 0,
        cursor: [],
      })),
    );
    await f.caughtUp(subject);
  }
  const updated = await pairs();
  expect(updated).toEqual([
    initial[0],
    { outbound_order: 'name', forward: '0updated tag', holder: '0updated book', inverse: '0updated book' },
  ]);
  const notices = await keys(book);
  expect((await patch(book, 1, request, key)).body).toEqual({ subject: book, revision: 2 });
  expect((await patch(book, 2, request)).body).toEqual({ subject: book, revision: 2 });
  expect((await patch(book, 2, { aliases: { en: ['Two'] } })).body).toEqual({ subject: book, revision: 3 });
  expect((await patch(book, 3, { descriptions: { en: 'Description' } })).body).toEqual({ subject: book, revision: 4 });
  expect((await patch(book, 4, { labels: { en: 'UPDATED BOOK' } })).body).toEqual({ subject: book, revision: 5 });
  expect(await keys(book)).toEqual(notices);
  await f.caughtUp(book);
  expect(await pairs()).toEqual(updated);
}, 60_000);
