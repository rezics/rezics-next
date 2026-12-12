import { expect, expectTypeOf, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';

test.each(['text', 'envelope'])('generated archive %s upload sends the reviewed revision', async (format) => {
  const id = '019a1b2c-3d4e-7f00-8a00-000000000001';
  const labelId = '019a1b2c-3d4e-7f00-8a00-000000000002';
  const acknowledged = {
    ordinal: 0,
    status: 'acknowledged',
    result: { effect: 'label.create', labelId, revision: 1 },
  };
  const replies: unknown[] = [
    { uploadId: id, state: 'ready', rows: 1, recordBytes: 20, coverage: [], createdAt: '', expiresAt: '' },
    {
      uploadId: id,
      state: 'ready',
      coverage: [],
      records: [{ ordinal: 0, section: 'labels', evidence: {}, status: 'create', review: {}, reviewRevision: 1 }],
      next: null,
    },
    { uploadId: id, reviewed: [{ ordinal: 0, status: 'create', reviewRevision: 2 }] },
    { uploadId: id, applied: [acknowledged] },
  ];
  const { client, sent } = recordingClient(replies.map((reply) => Response.json(reply)));
  const archive = { manifest: { version: 2 }, records: [{ section: 'labels', normalized_name: 'chosen' }] };
  expectTypeOf<Parameters<typeof client.libraryArchiveMerges.post>[0]>().toEqualTypeOf<
    string | Blob | { manifest: Record<string, unknown>; records: Record<string, unknown>[] }
  >();
  const raw = JSON.stringify(archive, null, 2);
  const upload = await client.libraryArchiveMerges.post(format === 'text' ? raw : archive, {
    headers: { 'idempotency-key': 'upload-reviewed-archive' },
  });
  if (!upload.data) throw new Error('upload unavailable');
  const owner = client.libraryArchiveMerges({ id: upload.data.uploadId });
  expectTypeOf<Parameters<typeof owner.apply.post>[0]>().toEqualTypeOf<{
    items: { ordinal: number; reviewRevision: number }[];
  }>();
  const preview = await owner.preview.get({ query: { limit: 1 } });
  const row = preview.data?.records[0];
  if (!row) throw new Error('preview unavailable');
  expect(row.ordinal).toBe(0);
  expect(row.reviewRevision).toBe(1);

  const review = await owner.review.patch({
    items: [{ ordinal: row.ordinal, kind: 'label', target: { mode: 'create' } }],
  });
  const reviewed = review.data?.reviewed[0];
  if (!reviewed) throw new Error('review unavailable');
  expect(reviewed).toEqual({ ordinal: 0, status: 'create', reviewRevision: 2 });

  const apply = await owner.apply.post({
    items: [{ ordinal: reviewed.ordinal, reviewRevision: reviewed.reviewRevision }],
  });
  expect(apply.data?.applied).toEqual([acknowledged]);
  expect(await sent[0]?.text()).toBe(format === 'text' ? raw : JSON.stringify(archive));
  expect(sent.map(({ method, url }) => [method, new URL(url).pathname])).toEqual([
    ['POST', '/v1/libraryArchiveMerges'],
    ['GET', `/v1/libraryArchiveMerges/${id}/preview`],
    ['PATCH', `/v1/libraryArchiveMerges/${id}/review`],
    ['POST', `/v1/libraryArchiveMerges/${id}/apply`],
  ]);
  expect(await sent[2]!.json()).toEqual({ items: [{ ordinal: 0, kind: 'label', target: { mode: 'create' } }] });
  expect(await sent[3]!.json()).toEqual({ items: [{ ordinal: 0, reviewRevision: 2 }] });
});
