import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { editionLinkAddress, editionLinkLines, previewEditionLinkRows } from '../src/library/collections/editor/collection-edition-links';
import { addCollectionMemberRecord } from '../src/library/collections/collection-records';

const collectionId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const edition = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const former = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const missing = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const unavailable = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const memberId = '0192f3a0-6c1e-7b2a-9d4e-000000000006';
const idempotencyKey = '0192f3a0-6c1e-7b2a-9d4e-000000000007';
const origin = 'https://rezics.com';
const path = (id: string, slug = 'harbour') => `/en/subjects/${id}/${slug}`;
const link = (id: string, slug?: string) => origin + path(id, slug);

test('Edition paste bounds the input and accepts only the official overview address', () => {
  const canonical = link(edition);
  expect(editionLinkLines(` ${canonical}\r\n\r\nother\n${canonical} `)).toEqual([canonical, 'other', canonical]);
  expect(editionLinkLines(Array.from({ length: 10 }, () => canonical).join('\n'))).toHaveLength(10);
  expect(editionLinkLines(Array.from({ length: 11 }, () => canonical).join('\n'))).toBeNull();
  expect(editionLinkLines(' '.repeat(8_193))).toBeNull();
  expect(editionLinkAddress(`${origin}/zh-Hans/subjects/${edition}/%E7%89%88`)).toEqual({
    id: edition,
    locale: 'zh-Hans',
    path: `/zh-Hans/subjects/${edition}/版`,
  });
  for (const address of [
    canonical.replace('rezics.com', 'rezics.com.example.test'),
    canonical.replace('rezics.com', 'owner@rezics.com'),
    canonical.replace('/en/', '/zz/'),
    link(edition, '%2f'),
    link(edition, '%2e%2e'),
    `${canonical}/read`,
    `${canonical}?query=other`,
    `${canonical}#location`,
  ])
    expect(editionLinkAddress(address)).toBeNull();
});

test('preview preserves repeated occurrences and distinguishes redirects, missing Editions and failed reads', async () => {
  const reads: string[] = [];
  const readEdition = async ({ id }: { id: string }) => {
    reads.push(id);
    if (id === unavailable) throw new Error('Dependency unavailable');
    if (id === missing) return null;
    return { id: edition, title: 'Harbour', href: path(edition) };
  };
  const inputs = [
    link(edition),
    link(former),
    'invalid',
    link(edition),
    link(edition, 'old-slug'),
    link(missing),
    link(unavailable),
  ];
  const rows = await previewEditionLinkRows(inputs, readEdition);
  expect(rows.map((row) => [row.input, row.status])).toEqual([
    [inputs[0], 'canonical'],
    [inputs[1], 'redirect'],
    [inputs[2], 'invalid'],
    [inputs[3], 'canonical'],
    [inputs[4], 'redirect'],
    [inputs[5], 'invalid'],
    [inputs[6], 'unavailable'],
  ]);
  expect(rows[1]).toMatchObject({ id: edition, href: link(edition) });
  expect(rows[3]).toEqual(rows[0]);
  expect(reads).toEqual([edition, former, missing, unavailable]);
});

const write = () =>
  new Request('https://site.example.test/_serverFn/collection', {
    method: 'POST',
    headers: { authorization: 'Bearer owner-access-token' },
  });
const command = { collectionId, subjectId: edition, note: null, idempotencyKey };
const success = {
  member: {
    id: memberId,
    target: { family: 'subject', id: edition },
    subjectId: edition,
    note: null,
    addedAt: '2026-12-01T00:00:00Z',
  },
};

test('Website reads the native revision header and can replay the same guarded add after an unknown acknowledgement', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      if (requests.length === 1) throw new TypeError('Lost original response');
      const headers = requests.length === 2 ? { 'Library-Collection-Revision': '9' } : undefined;
      return Response.json(success, { status: 201, ...(headers ? { headers } : {}) });
    },
  });
  const input = { ...command, revision: 7 };
  expect(await addCollectionMemberRecord(client, write(), {}, input)).toEqual({ ok: false, reason: 'unavailable' });
  expect(await addCollectionMemberRecord(client, write(), {}, input)).toEqual({ ok: true, id: memberId, revision: 9 });
  expect(await addCollectionMemberRecord(client, write(), {}, command)).toEqual({ ok: false, reason: 'invalid' });
  expect(await addCollectionMemberRecord(client, write(), {}, { ...command, expectedVisibility: 'private' })).toEqual({
    ok: true,
    id: memberId,
  });
  for (const request of requests.slice(0, 2)) {
    expect(request.url).toBe(`https://kernel.example.test/v1/collections/${collectionId}/members`);
    expect(request.method).toBe('POST');
    expect(request.headers.get('if-match')).toBe('"7"');
    expect(request.headers.get('authorization')).toBe('Bearer owner-access-token');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
    expect(await request.json()).toEqual({ target: { family: 'subject', id: edition } });
  }
  expect(requests[2]!.headers.get('if-match')).toBeNull();
  expect(await requests[2]!.json()).toEqual({
    target: { family: 'subject', id: edition },
    expectedVisibility: 'private',
  });
});

test('a conditional response without an exact revision or with unknown effects stays uncertain', async () => {
  const responses = [
    Response.json(success, { status: 201 }),
    Response.json(success, { status: 201, headers: { 'Library-Collection-Revision': '8e0' } }),
    Response.json({ code: 'conflict', effect_status: 'unknown' }, { status: 409 }),
    Response.json({ code: 'conflict', effect_status: 'not_applied' }, { status: 409 }),
  ];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async () => responses.shift()!,
  });
  for (let index = 0; index < 3; index++)
    expect(await addCollectionMemberRecord(client, write(), {}, { ...command, revision: 7 })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  expect(await addCollectionMemberRecord(client, write(), {}, { ...command, revision: 7 })).toEqual({
    ok: false,
    reason: 'conflict',
  });
});
