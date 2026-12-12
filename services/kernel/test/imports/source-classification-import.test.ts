import { afterAll, beforeAll, expect, expectTypeOf, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { KernelClient } from '@rezics/client';
import { bundledDigest } from '@rezics/definitions/bundled';
import { projectSourceClassification } from '../../../../packages/conversion/src/index.ts';
import {
  classificationOperationDigest,
  intendedFromProjection,
} from '../../../importer/src/runtime/source-classification.ts';
import { sourceImportFixture, vnRecord } from '../../../importer/tests/support/source-import.ts';
import { Importer } from '../../../importer/src/runtime/importer.ts';
import { createImportTransport } from '../../../importer/src/api/import-client.ts';
import type { ClassificationAssociation, ImportTransport } from '../../../importer/src/api/import-contract.ts';
import { createSourceRegistration } from '../../../importer/src/providers/source-registry.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { Statement } from '../../src/semantic/item.ts';
import { classificationQualifiersDigest } from '../../src/rating/register.ts';
import { fixtureFetch } from './type-helpers.ts';
import {
  createSourceStatisticLifecycleFixture,
  type SourceStatisticLifecycleFixture,
} from '../rating/source-statistic-lifecycle-fixture.ts';

let fixture: SourceStatisticLifecycleFixture;
beforeAll(async () => {
  fixture = await createSourceStatisticLifecycleFixture();
}, 180_000);
afterAll(async () => {
  await fixture?.close();
}, 180_000);

test('generated KernelClient mounts source-classifications routes and DTOs', () => {
  type Client = ReturnType<KernelClient['subjects']>['source-classifications'];
  type Put = Parameters<Client['$put']['post']>[0];
  type Read = NonNullable<Awaited<ReturnType<Client['$read']['post']>>['data']>;
  expectTypeOf<Exclude<keyof Client, '~path'>>().toEqualTypeOf<'$read' | '$put' | '$clear'>();
  expectTypeOf<Client['$clear']['post']>().toBeFunction();
  expectTypeOf<Put['expectedObservation']>().toEqualTypeOf<string | null>();
  expectTypeOf<Put['association']>().toEqualTypeOf<ClassificationAssociation>();
  expectTypeOf<Put['association']['qualifiersDigest']>().toEqualTypeOf<string>();
  expectTypeOf<Read['items'][number]['state']>().toEqualTypeOf<'available' | 'unavailable'>();
});

async function associationForFixture() {
  const targetId = await fixture.createSubject({
    type: 'skos:Concept',
    labels: { en: 'Authored classification target' },
  });
  const subjectId = await fixture.createSubject({
    type: 'schema:Book',
    labels: { en: 'Authored classification subject' },
    statements: {
      'schema:keywords': [
        {
          property: { id: 'schema:keywords' },
          value: { type: 'value', content: targetId },
          qualifiers: [],
          references: [
            {
              parts: [
                {
                  property: { id: 'schema:url' },
                  value: { type: 'value', content: 'https://example.test/authored-classification' },
                },
              ],
            },
          ],
        },
      ],
    },
  });
  const response = await fixture.request('GET', `/v1/subjects/${subjectId}`);
  expect(response.status, await response.clone().text()).toBe(200);
  const body = (await response.json()) as { subject: { statements: Record<string, Statement[]> } };
  const statement = body.subject.statements['schema:keywords']![0]!;
  return {
    subjectId,
    targetId,
    candidateId: statement.id,
    property: 'schema:keywords',
    contextId: GLOBAL_CONTEXT,
    revision: statement.rezics.revision,
    release: bundledDigest,
    qualifiersDigest: classificationQualifiersDigest(statement.qualifiers),
  };
}

test('admitted classification uses the mounted client, retains provenance separately from ballots and resolves CAS', async () => {
  const association = await associationForFixture();
  const temporaryRoot = resolve(import.meta.dir, '../../../../.temp');
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(join(temporaryRoot, 'classification-import-'));
  const ballotCounts = async () => {
    const votes = await fixture.database.admin.query('SELECT count(*)::text AS n FROM rating.vote');
    const ballots = await fixture.database.admin.query(
      'SELECT count(*)::text AS n FROM rating.classification_ballot_actor',
    );
    return [votes.rows[0]?.n, ballots.rows[0]?.n];
  };
  const ballotsBefore = await ballotCounts();
  let loseNextPutResponse = false;
  const putRequests: { body: string; key: string | null }[] = [];
  let facts: Record<string, unknown> = {
    sourceAlias: 'trusted-fixture',
    sourceRecordId: 'v123',
    sourceRevision: '7',
    sourceAssociationId: 'g12',
    converterRevision: 'fixture@1',
    observedAt: '2026-11-03T00:00:00.000Z',
    coverage: { kind: 'unknown' },
    attribution: 'Authored integration fixture; not VNDB classification data',
    licence: { id: 'Fixture-1.0', url: 'https://example.test/licence' },
    value: { kind: 'observation', confidence: 2.4, lie: false },
  };
  const client = createImportTransport({
    origin: 'https://kernel.test',
    tokenProvider: async () => fixture.bearer,
    maxAttempts: 1,
    fetch: fixtureFetch(async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (path.endsWith(':put'))
        putRequests.push({ body: await request.clone().text(), key: request.headers.get('idempotency-key') });
      const response = await fixture.app.handle(request);
      if (loseNextPutResponse && path.endsWith(':put')) {
        loseNextPutResponse = false;
        await response.body?.cancel();
        throw new TypeError('classification response lost after commit');
      }
      return response;
    }),
  });
  const transport: ImportTransport = {
    // The batch fixture binds the existing Subject. Classification requests go through the mounted client.
    ...sourceImportFixture(association.subjectId),
    readSourceClassifications: client.readSourceClassifications,
    writeSourceClassification: client.writeSourceClassification,
    clearSourceClassification: client.clearSourceClassification,
  };
  const importer = new Importer({
    path: join(directory, 'state.sqlite'),
    transport,
    classificationAdmission: {
      facts: () => facts,
      association: () => association,
    },
  });
  const run = () =>
    importer.runRecords(
      createSourceRegistration('vndb'),
      (async function* () {
        yield vnRecord();
      })(),
    );
  try {
    loseNextPutResponse = true;
    expect((await run()).status).toBe('bulk-failed');
    expect((await run()).status).toBe('committed');
    expect(putRequests).toHaveLength(2);
    expect(putRequests[1]).toEqual(putRequests[0]);
    expect(JSON.parse(putRequests[0]!.body)).toMatchObject({ expectedObservation: null });

    const read = await client.readSourceClassifications({
      subjectId: association.subjectId,
      associations: [association],
    });
    const intended = intendedFromProjection(projectSourceClassification(facts), association);
    if (!intended) throw new Error('The admitted classification must bind to the native association');
    expect(read[0]).toMatchObject({
      state: 'available',
      value: {
        association,
        observation: { digest: classificationOperationDigest(intended) },
        sourceAlias: 'trusted-fixture',
        sourceRecordId: 'v123',
        sourceAssociationId: 'g12',
        attribution: 'Authored integration fixture; not VNDB classification data',
        licence: 'Fixture-1.0',
      },
    });

    facts = { ...facts, value: { kind: 'observation', confidence: 1.2, lie: false } };
    expect((await run()).status).toBe('observation-conflict');
    const pending = (await importer.pageClassificationConflicts('vndb')).operations[0]!;
    const original = importer.classificationDetail('vndb', pending.operationId)!.intended;
    const resolved = await importer.resolveClassification('vndb', pending.operationId, pending.reviewedHead!.digest);
    expect(resolved.status).toBe('delivered');
    expect(importer.classificationDetail('vndb', pending.operationId)!.intended).toEqual(original);
    const current = await client.readSourceClassifications({
      subjectId: association.subjectId,
      associations: [association],
    });
    const currentItem = current[0];
    if (currentItem?.state !== 'available') throw new Error('Missing classification observation read result');
    expect(currentItem).toMatchObject({
      state: 'available',
      value: { confidence: { state: 'available', value: 1.2 }, sourceRecordId: 'v123' },
    });
    expect(await ballotCounts()).toEqual(ballotsBefore);

    const digest = currentItem.value.observation.digest;
    facts = {
      ...facts,
      value: { kind: 'observation', confidence: 2.8, lie: false },
      licence: { id: 'ODbL-1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
    };
    expect((await run()).status).toBe('committed');
    expect(putRequests).toHaveLength(3);
    expect(
      await client.readSourceClassifications({ subjectId: association.subjectId, associations: [association] }),
    ).toMatchObject([{ state: 'available', value: { observation: { digest } } }]);
    expect(await ballotCounts()).toEqual(ballotsBefore);
  } finally {
    await importer.close();
    await rm(directory, { recursive: true, force: true });
  }
});
