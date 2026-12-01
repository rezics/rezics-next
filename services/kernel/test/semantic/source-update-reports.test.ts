import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { acquireSource, prepareCitedProposal, submitCitedProposal } from '../../../importer/src/on-demand/index.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { attributionFixture, global, status, type AttributionFixture } from './support/source-record-attribution.ts';

let db: GrowthDatabase;
let fixture: AttributionFixture;
beforeAll(async () => {
  db = await openGrowthDatabase();
  fixture = await attributionFixture(db, db.openPool({ max: 1 }));
});
afterAll(async () => {
  await db?.close();
});

const report = {
  evidenceUrl: 'https://catalogue.example.test/records/240#revision-19',
  sourceModifiedOn: '2024-02-29',
};

test('a dated external report and authorized replay leave the catalogue unchanged before another actor proposes an edit', async () => {
  const subject = await fixture.create();
  const route = routeOf(subject.id)!;
  const revisions = `/v1/subjects/${subject.id}/revisions`;
  const candidates = `/v1/subjects/${subject.id}/candidates`;
  const updates = `/v1/subjects/${subject.id}/source-updates`;
  const before = status(await fixture.call('GET', revisions, undefined, 'person'), 200);
  expect(status(await fixture.call('GET', updates, undefined, 'person'), 200)).toEqual({ reports: [] });
  const key = randomUUID();
  const acknowledgement = status(await fixture.call('POST', updates, report, 'editor', key), 201);
  expect(acknowledgement).toEqual({ id: expect.any(String), recordedAt: expect.any(String) });
  expect(acknowledgement.recordedAt).toBe(new Date(acknowledgement.recordedAt).toISOString());

  expect(status(await fixture.call('POST', updates, report, 'editor', key), 201)).toEqual(acknowledgement);
  status(await fixture.call('POST', updates, { ...report, sourceModifiedOn: '2024-03-01' }, 'editor', key), 422);
  expect(status(await fixture.call('GET', updates, undefined, 'person'), 200)).toEqual({
    reports: [{ ...acknowledgement, ...report }],
  });
  expect(status(await fixture.call('GET', revisions, undefined, 'person'), 200)).toEqual(before);
  const author = await db.admin.query(
    `SELECT b.principal_id FROM editorial.write_basis b
     JOIN semantic.erasure_provenance p USING (partition_no, transaction_id)
     JOIN semantic.erasure_locator l ON l.partition_no = p.partition_no AND l.record_key = p.record_key
       AND l.store = 'write_basis' AND l.role = 'actor' AND l.account_id = b.principal_id
     WHERE b.partition_no = $1 AND b.transaction_id = $2`,
    [partitionOf(route), acknowledgement.id],
  );
  expect(author.rows).toEqual([{ principal_id: fixture.accounts.editor }]);

  const publisherFetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const request = new Request(input, init);
      expect(request.url).toBe('https://catalogue.example.test/records/240');
      expect(request.headers.get('authorization')).toBeNull();
      return Response.json({ language: 'ja' });
    },
    { preconnect() {} },
  );
  const acquired = await acquireSource({ url: report.evidenceUrl }, { fetch: publisherFetch });
  const prepared = prepareCitedProposal({
    subjectId: subject.id,
    idempotencyKey: randomUUID(),
    citation: acquired.citation,
    statement: {
      property: { id: 'schema:inLanguage' },
      value: { type: 'value', content: JSON.parse(acquired.text).language },
      references: [
        {
          parts: [
            { property: { id: 'schema:url' }, value: { type: 'value', content: acquired.citation } },
            {
              property: { id: 'schema:dateModified' },
              value: {
                type: 'value',
                content: {
                  time: '+2024-02-29T00:00:00Z',
                  precision: 11,
                  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
                },
              },
            },
          ],
        },
      ],
    },
  });
  const kernelFetch = Object.assign(
    (input: string | URL | Request, init?: RequestInit): Promise<Response> => fixture.handle(new Request(input, init)),
    { preconnect() {} },
  );
  const submit = () =>
    submitCitedProposal(prepared, {
      apiOrigin: 'https://kernel.test',
      token: () => fixture.real.refreshBearer('person'),
      fetch: kernelFetch,
    });
  const proposed = await submit();
  expect(proposed.kind).toBe('proposed-awaiting-review');
  if (proposed.kind !== 'proposed-awaiting-review') throw new Error('Expected an ordinary pending candidate');
  expect(await submit()).toEqual(proposed);
  const pending = status(
    await fixture.call('GET', `${candidates}?property=schema%3AinLanguage`, undefined, 'person'),
    200,
  );
  const candidate = pending.candidates.find((row: { id: string }) => row.id === proposed.candidate);
  expect(candidate?.decision).toBeNull();
  const references = candidate.statement.references as {
    hash: string;
    parts: { property: { id: string }; value: unknown }[];
  }[];
  expect(references).toHaveLength(1);
  expect(references[0]!.hash).toMatch(/^[a-f0-9]{64}$/);
  expect(references[0]!.parts.map(({ property, value }) => ({ property: { id: property.id }, value }))).toEqual(
    prepared.statement.references[0]!.parts,
  );
  const editor = await db.admin.query(
    `SELECT b.principal_id FROM semantic.revision r
     JOIN editorial.write_basis b ON b.partition_no = r.route / 16 AND b.transaction_id = r.recorded_transaction_id
     WHERE r.route = $1 AND r.subject_id = $2 AND r.revision = $3`,
    [route, subject.id, proposed.revision],
  );
  expect(editor.rows).toEqual([{ principal_id: fixture.accounts.person }]);
  await fixture.drain(subject.id);
  expect((await fixture.read(subject.id)).statements['schema:inLanguage']).toBeUndefined();
  await fixture.select(subject.id, proposed.candidate, 'schema:inLanguage', undefined, 'importer');
  await fixture.drain(subject.id);
  expect((await fixture.read(subject.id)).statements['schema:inLanguage'][0].value.content).toBe('ja');

  await fixture.real.revoke(global, 'editor', 'statement:propose');
  try {
    status(await fixture.call('POST', updates, report, 'editor', key), 403);
  } finally {
    await fixture.real.grant(global, 'editor', 'statement:propose');
  }
  status(await fixture.call('POST', `/v1/subjects/${subject.id}:hide`, { reason: 'Withhold the Subject' }), 200);
  status(await fixture.call('GET', updates, undefined, 'person'), 404);
  status(await fixture.call('POST', updates, report, 'editor', key), 404);
});

test('report validation and Access reject invalid dates, credentials and missing Subjects', async () => {
  const { id } = await fixture.create();
  const path = `/v1/subjects/${id}/source-updates`;
  for (const invalid of [
    { ...report, sourceModifiedOn: '2023-02-29' },
    { ...report, evidenceUrl: 'https://account:secret@catalogue.example.test/240' },
    { ...report, evidenceUrl: 'data:text/plain,240' },
    { ...report, recordedAt: '2024-02-29T00:00:00Z' },
  ])
    status(await fixture.call('POST', path, invalid, 'editor'), 400);
  status(await fixture.call('POST', path, report, null), 401);
  status(await fixture.call('POST', path, report, 'ordinary'), 403);
  status(await fixture.call('POST', `/v1/subjects/${newId(30000)}/source-updates`, report, 'editor'), 404);
  expect(status(await fixture.call('GET', path, undefined, 'person'), 200)).toEqual({ reports: [] });
});
