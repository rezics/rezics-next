import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { INTERACTIVE_CHUNK_BYTES, type InteractiveSubmission } from '@rezics/operations/interactive-post';
import {
  createInteractiveClient,
  downloadInteractiveSource,
  publishInteractive,
  saveInteractiveDraft,
  uploadInteractive,
} from '../src/interactive-post.ts';
import { json, recordingClient } from './recording-client.ts';

const id = () => crypto.randomUUID();
const bytes = (text: string) => new TextEncoder().encode(text);
const describe = (data: Uint8Array) => ({
  byteCount: data.length,
  sha256: createHash('sha256').update(data).digest('hex'),
});

test('resume binds the exact reply parent and both digests, then continues from the server prefix', async () => {
  const threadId = id();
  const target = { kind: 'reply' as const, threadId, parentId: id() };
  const source = new Uint8Array(INTERACTIVE_CHUNK_BYTES + 3);
  source.set(bytes('end'), INTERACTIVE_CHUNK_BYTES);
  const output = bytes('compiled story');
  const manifest = { source: describe(source), output: describe(output) };
  const prepared = { source, output, manifest };
  const packageVersionId = id();
  const status = { packageVersionId, threadId, target, state: 'uploading', nextIndex: 1, expiresAt: null, ...manifest };
  const sealed = { ...status, state: 'sealed', nextIndex: 2 };
  const { client, sent } = recordingClient([
    json(200, { ...status, target: { ...target, parentId: id() } }),
    json(200, { ...status, output: describe(bytes('different compilation')) }),
    json(200, status),
    json(200, { ...status, nextIndex: 2 }),
    json(200, sealed),
    json(200, sealed),
  ]);
  const call = createInteractiveClient(client);
  const progress: number[] = [];
  const options = {
    resume: packageVersionId,
    target,
    key: id(),
    onProgress: (received: number) => progress.push(received),
  };
  await expect(uploadInteractive(call, prepared, options)).rejects.toMatchObject({ status: 409 });
  await expect(uploadInteractive(call, prepared, options)).rejects.toMatchObject({ status: 409 });
  expect(progress).toEqual([]);
  await expect(uploadInteractive(call, prepared, options)).resolves.toEqual(sealed);
  expect(progress).toEqual([INTERACTIVE_CHUNK_BYTES, source.length, source.length]);
  await expect(uploadInteractive(call, prepared, options)).resolves.toEqual(sealed);
  expect(sent.map((request) => new URL(request.url).pathname.split('/').at(-1))).toEqual([
    'status',
    'status',
    'status',
    'append',
    'seal',
    'status',
  ]);
  expect(await sent[3]!.json()).toEqual({
    packageVersionId,
    index: 1,
    base64: 'ZW5k',
    sha256: describe(bytes('end')).sha256,
  });
  expect(sent[3]!.headers.get('idempotency-key')).toBe(JSON.stringify(packageVersionId + '-part-1'));
  expect(sent[4]!.headers.get('idempotency-key')).toBe(JSON.stringify(packageVersionId + '-seal'));
});

test('a valid source part from a different submission cannot be saved as the reviewed archive', async () => {
  const locator = { purpose: 'review' as const, approvalId: id() };
  const other = bytes('other');
  const { client, sent } = recordingClient([
    json(200, { index: 0, sha256: describe(other).sha256, base64: other.toBase64() }),
  ]);
  await expect(
    downloadInteractiveSource(createInteractiveClient(client), locator, describe(bytes('story'))),
  ).rejects.toMatchObject({ code: 'interactive_source_mismatch' });
  expect(await sent[0]!.json()).toEqual({ ...locator, index: 0 });
});

test('a private opening consumes its reserved draft key without an approval or a publication', async () => {
  const threadId = id();
  const packageVersionId = id();
  const key = id();
  const target = { kind: 'opening' as const, placeId: id(), idempotencyKey: key };
  const input = {
    target,
    packageVersionId,
    body: fromPlainText('The lighthouse.'),
    title: 'Wren Point',
    licence: 'LicenseRef-rezics-terms',
  };
  const sealed = {
    target,
    threadId,
    packageVersionId,
    state: 'sealed',
    nextIndex: 1,
    expiresAt: null,
    source: describe(bytes('source')),
    output: describe(bytes('output')),
  };
  const presentation = { kind: 'web', version: 1, packageVersionId };
  const post = {
    threadId,
    id: id(),
    revisionId: id(),
    authorId: id(),
    parentId: null,
    visibility: 'draft',
    availability: 'available',
    body: input.body,
    licence: input.licence,
    presentation: { ...presentation, byteCount: sealed.output.byteCount },
  };
  const thread = { id: threadId, firstPost: post, title: input.title, interactivePilot: true, placeId: target.placeId };
  const { client, sent } = recordingClient([
    json(200, sealed),
    json(200, sealed),
    json(201, { thread }),
    json(200, { post }),
  ]);
  await expect(saveInteractiveDraft(client, input, { key: id() })).rejects.toMatchObject({
    code: 'interactive_target_mismatch',
  });
  await expect(saveInteractiveDraft(client, input, { key })).resolves.toEqual({
    threadId,
    packageVersionId,
    postId: post.id,
    revisionId: post.revisionId,
  });
  expect(sent[2]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(await sent[2]!.json()).toEqual({
    body: input.body,
    title: input.title,
    licence: input.licence,
    visibility: 'draft',
    placeId: target.placeId,
    presentation,
  });
});

test('an edit pins its reviewed revision and a lost readback never publishes it twice', async () => {
  const threadId = id();
  const postId = id();
  const revisionId = id();
  const approvalId = id();
  const target = { kind: 'edit' as const, threadId, postId, baseRevisionId: id() };
  const review: InteractiveSubmission = {
    target,
    approvalId,
    threadId,
    packageVersionId: id(),
    authorId: id(),
    placeId: id(),
    postId: null,
    revisionId: null,
    state: 'approved',
    mediaIds: [],
    subjectIds: [],
    version: 2,
    reason: 'Reviewed the exact version.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    title: null,
    body: fromPlainText('A light at sea.'),
    excerpt: 'A light at sea.',
    licence: 'LicenseRef-rezics-terms',
    source: describe(bytes('source')),
    output: describe(bytes('output')),
  };
  const post = {
    id: postId,
    revisionId,
    threadId,
    visibility: 'published',
    availability: 'available',
    body: review.body,
    authorId: review.authorId,
    licence: review.licence,
    mediaIds: [],
    subjectIds: [],
    presentation: {
      kind: 'web',
      version: 1,
      packageVersionId: review.packageVersionId,
      byteCount: review.output.byteCount,
    },
  };
  const receipt = { approvalId, packageVersionId: review.packageVersionId, threadId, postId, revisionId };
  const { client, sent } = recordingClient([
    json(200, review),
    json(201, { post }),
    json(200, { post: { ...post, body: fromPlainText('Different text.') } }),
    json(200, { ...review, postId, revisionId, state: 'published', version: 3 }),
    json(200, { post }),
  ]);
  const key = id();
  await expect(publishInteractive(client, approvalId, { key })).rejects.toMatchObject({ receipt });
  await expect(publishInteractive(client, approvalId, { key })).resolves.toEqual(receipt);
  expect(sent.map((request) => request.method + ' ' + new URL(request.url).pathname)).toEqual([
    'POST /v1/interactive-posts/inspect',
    'POST /v1/posts/' + postId + '/revisions',
    'GET /v1/posts/' + postId + '/revisions/' + revisionId,
    'POST /v1/interactive-posts/inspect',
    'GET /v1/posts/' + postId + '/revisions/' + revisionId,
  ]);
  expect(sent[1]!.headers.get('if-match')).toBe(JSON.stringify(target.baseRevisionId));
  expect(sent[1]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(await sent[1]!.json()).toEqual({
    body: review.body,
    licence: review.licence,
    mediaIds: [],
    subjectIds: [],
    presentation: { kind: 'web', version: 1, packageVersionId: review.packageVersionId, approvalId },
  });
});
