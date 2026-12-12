import { expect, expectTypeOf, test } from 'bun:test';
import { json, recordingClient } from './recording-client.ts';
import {
  zoneCollections,
  zoneReadPage,
  zoneSubjects,
  type KernelClient,
  type ZoneCollectionsPage,
  type ZoneCollectionsQuery,
  type ZoneSubjectListPage,
} from '../src/index.ts';

const ORIGIN = 'https://kernel.test';
const ZONE_ID = '019a1b2c-3d4e-7f00-8a00-000000000001';
const COLLECTION_ID = '019a1b2c-3d4e-7f00-8a00-000000000002';

test('the installed Zone namespace receives a native Collection page envelope', async () => {
  const page: ZoneCollectionsPage = {
    collections: [
      {
        id: COLLECTION_ID,
        membershipKind: 'curated',
        curatorAccountId: null,
        title: 'Public shelf',
        description: null,
        visibility: 'public',
        presentationKind: null,
        presentationKindSource: 'owner',
        coverSource: 'none',
        revision: 1,
        memberCount: 0,
        orderEpoch: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    next: null,
  };
  const { client, sent } = recordingClient([json(200, page)]);
  const query: ZoneCollectionsQuery = { limit: '1' };
  const result = await zoneCollections(client, ZONE_ID).get({ query });

  expect(sent.map(({ url, method }) => [url, method])).toEqual([
    [`${ORIGIN}/v1/zones/${ZONE_ID}/collections?limit=1`, 'GET'],
  ]);
  expect(result.status).toBe(200);
  expect(result.error).toBeNull();
  expect(result.data).toEqual(page);
  expectTypeOf(result.data!.collections[0]!.id).toEqualTypeOf<string>();
  expectTypeOf<ZoneCollectionsPage['next']>().toEqualTypeOf<string | null>();
});

test('native Zone refusals remain errors and an invalid bearer is sent without anonymous downgrade', async () => {
  const refused = {
    type: 'https://rezics.com/problems/invalid_credentials',
    title: 'Invalid Credentials',
    status: 401,
    code: 'invalid_credentials',
    retryable: false,
    effect_status: 'not_applicable',
    request_id: '019a1b2c-3d4e-7f00-8a00-0000000000ff',
  };
  const { client, sent } = recordingClient([json(401, refused)], { headers: { authorization: 'Bearer revoked' } });
  const result = await zoneCollections(client, ZONE_ID).get();

  expect(sent[0]!.headers.get('authorization')).toBe('Bearer revoked');
  expect(result.status).toBe(401);
  expect(result.data).toBeNull();
  expect(result.error).toMatchObject({ status: 401, value: refused });
});

test('the installed Zone namespace receives native page composition and subject-list envelopes', async () => {
  const page: ZoneSubjectListPage = {
    subjects: [
      {
        id: COLLECTION_ID,
        type: 'schema:Book',
        labels: { en: 'Listed' },
        summary: {
          id: COLLECTION_ID,
          type: 'schema:Book',
          types: ['schema:Book'],
          label: { value: 'Listed', language: 'en' },
          creativeWork: true,
          cover: null,
        },
      },
    ],
    next: null,
  };
  const { client, sent } = recordingClient([json(200, page), json(202, { next: 'opaque-progress' })]);
  const listed = await zoneSubjects(client, ZONE_ID).get({ query: { limit: '20' } });
  const prepared = await zoneReadPage(client, ZONE_ID).post({ target: { route: '' } });
  expect(sent.map(({ url, method }) => [url, method])).toEqual([
    [`${ORIGIN}/v1/zones/${ZONE_ID}/subjects?limit=20`, 'GET'],
    [`${ORIGIN}/v1/zones/${ZONE_ID}:readPage`, 'POST'],
  ]);
  expect(listed.status).toBe(200);
  expect(listed.data).toEqual(page);
  expect(prepared.status).toBe(202);
  expect(prepared.data).toEqual({ next: 'opaque-progress' });
  expectTypeOf<ReturnType<KernelClient['zones']>['subjects']['get']>().not.toBeNever();
  expectTypeOf<ZoneSubjectListPage['subjects'][number]['id']>().toEqualTypeOf<string>();
});
