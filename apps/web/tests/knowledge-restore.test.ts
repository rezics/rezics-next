import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import {
  downloadKnowledgeNotebookBackup,
  knowledgeRestoreMaxBytes,
  previewKnowledgeRestore,
  restoreKnowledgeFile,
  type KnowledgeRestoreIntent,
  type KnowledgeRestorePreviewResult,
} from '../src/knowledge/restore-transfer';
import { KnowledgeRestoreVisit, type KnowledgeRestoreOperations } from '../src/knowledge/restore-visit';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const accountId = id(1);
const address = { kind: 'document', notebookId: id(2) } as const;
const notebookAddress = { kind: 'notebook' } as const;
const sha256 = 'a'.repeat(64);
const snapshot = fromPlainText('Exact TeX: \\frac{α}{β}\n  code();\nUnicode: 雪', 'blocks');
const backup = { version: 'knowledge-notebook-backup-v1', title: 'Notes', subjectId: id(3), documents: [], sha256 };
const document = {
  version: 'knowledge-document-export-v1',
  representation: 'authoring',
  selection: { representation: 'authoring', documentId: id(4), revisionId: id(5), sha256 },
  title: 'A theorem',
  language: null,
  licence: 'CC-BY-SA-4.0',
  subjectIds: [],
  snapshot,
  references: [],
  provenance: null,
  sha256,
};
const { title, language, licence } = document;
const preview = { sha256, title, language, licence, snapshot, referenceCount: 0, structureRevisionId: id(6) };
const receipt = {
  documentId: id(7),
  revisionId: id(8),
  placementId: id(9),
  notebookId: id(2),
  structureRevisionId: id(10),
};
const binding = { viewer: accountId, csrfToken: 'session-csrf', credential: 'sealed-original-credential' };
const file = new File([JSON.stringify(document)], 'document.json', { type: 'application/json' });
const json = (data: unknown, status = 200) => Response.json(data, { status });

test('authoring preview and confirmed restore send the reviewed digest and root structure revision', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return requests.length === 1 ? json(preview) : json(receipt, 201);
    }) as typeof fetch,
  });
  const bytes = await file.text();
  const result = await previewKnowledgeRestore(client, { address, bytes }, 'Bearer current');
  expect(result).toEqual({ state: 'ready', preview: { kind: 'document', ...preview } });
  const restored = await restoreKnowledgeFile(
    client,
    {
      address,
      bytes,
      sha256,
      selection: { kind: 'document', expectedStructureRevisionId: preview.structureRevisionId },
      idempotencyKey: id(11),
    },
    'Bearer original',
  );
  expect(restored).toEqual({ state: 'acknowledged', receipt: { kind: 'document', value: receipt } });
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/knowledge/notebooks/${address.notebookId}/documents:restorePreview`,
    `/v1/knowledge/notebooks/${address.notebookId}/documents:restoreFromExport`,
  ]);
  expect(requests.map((request) => [request.cache, request.redirect])).toEqual([
    ['no-store', 'manual'],
    ['no-store', 'manual'],
  ]);
  expect(requests.map((request) => request.headers.get('authorization'))).toEqual([
    'Bearer current',
    'Bearer original',
  ]);
  expect(requests[1]!.headers.get('idempotency-key')).toBe(JSON.stringify(id(11)));
  expect(await requests[1]!.json()).toEqual({
    document,
    sha256,
    expectedStructureRevisionId: preview.structureRevisionId,
    parentPlacementId: null,
  });
});

test('public artifacts and escaped duplicate members never reach Kernel', async () => {
  let calls = 0;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () => {
      calls++;
      return json(preview);
    }) as typeof fetch,
  });
  const normal = await file.text();
  const inputs = [
    JSON.stringify({ ...document, representation: 'public' }),
    normal.replace('"title":', '"ti\\u0074le":"Duplicate","title":'),
    normal.replace('"snapshot":', '"snapshot":{"wrong":true},"snapshot":'),
  ];
  for (const bytes of inputs)
    expect(await previewKnowledgeRestore(client, { address, bytes }, 'Bearer current')).toEqual({ state: 'invalid' });
  expect(calls).toBe(0);
});

test('notebook backup retains returned bytes and restore uses an account with no existing notebook', async () => {
  const bytes = JSON.stringify(backup, null, 2);
  const notebookReceipt = { notebookId: id(12), structureRevisionId: id(13), documentCount: 0 };
  const requests: Request[] = [];
  const clientFor = (decorate: (fetcher: typeof fetch) => typeof fetch = (fetcher) => fetcher) =>
    createKernelClient('https://kernel.test', {
      fetch: decorate((async (input, init) => {
        const request = new Request(input, init);
        requests.push(request);
        if (request.method === 'GET') return new Response(bytes, { headers: { 'content-type': 'application/json' } });
        if (request.url.endsWith('restorePreview'))
          return json({ title: backup.title, subjectId: backup.subjectId, sha256, documentCount: 0 });
        return json(notebookReceipt, 201);
      }) as typeof fetch),
    });
  const downloaded = await downloadKnowledgeNotebookBackup(clientFor, { accountId, notebookId: id(2) }, 'Bearer owner');
  expect(downloaded).toEqual({ state: 'ready', bytes });
  const client = clientFor();
  const result = await previewKnowledgeRestore(client, { address: notebookAddress, bytes }, 'Bearer new-account');
  expect(result).toEqual({
    state: 'ready',
    preview: { kind: 'notebook', title: backup.title, subjectId: backup.subjectId, sha256, documentCount: 0 },
  });
  expect(
    await restoreKnowledgeFile(
      client,
      {
        address: notebookAddress,
        bytes,
        sha256,
        selection: { kind: 'notebook' },
        idempotencyKey: id(14),
      },
      'Bearer new-account',
    ),
  ).toEqual({ state: 'acknowledged', receipt: { kind: 'notebook', value: notebookReceipt } });
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/accounts/${accountId}/knowledge/notebooks/${id(2)}/backup`,
    '/v1/knowledge/notebooks:restorePreview',
    '/v1/knowledge/notebooks:restoreFromBackup',
  ]);
  expect(await requests[2]!.json()).toEqual({ backup, sha256 });
});

function operations(updates: Partial<KnowledgeRestoreOperations> = {}): KnowledgeRestoreOperations {
  return {
    current: () => true,
    subscribeRetirement: () => () => {},
    preview: async () => ({ state: 'ready', preview: { kind: 'document', ...preview } }),
    prepare: async () => ({ state: 'ready', ...binding }),
    restore: async () => ({ state: 'acknowledged', receipt: { kind: 'document', value: receipt } }),
    ...updates,
  };
}

test('uncertain confirmation can only replay the original file, operands, credential and key', async () => {
  const sent: KnowledgeRestoreIntent[] = [];
  let preparations = 0;
  const visit = new KnowledgeRestoreVisit(
    address,
    operations({
      prepare: async () => {
        preparations++;
        return { state: 'ready', ...binding };
      },
      restore: async (intent) => {
        sent.push(intent);
        return sent.length === 1
          ? { state: 'uncertain' }
          : { state: 'acknowledged', receipt: { kind: 'document', value: receipt } };
      },
    }),
  );
  const disconnect = visit.connect();
  await visit.select(file);
  expect(visit.snapshot().restore.phase).toBe('review');
  expect(sent).toHaveLength(0);
  await visit.confirm();
  await visit.select(new File(['replacement'], 'replacement.json'));
  await visit.confirm();
  expect(visit.snapshot().restore).toMatchObject({ phase: 'uncertain', title });
  expect(preparations).toBe(1);
  expect(sent).toHaveLength(1);
  await visit.retry();
  expect(sent[0]).toBe(sent[1]);
  expect(sent[1]).toMatchObject({ bytes: await file.text(), sha256, binding, address });
  expect(visit.snapshot().restore).toMatchObject({ phase: 'done', title });
  disconnect();
});

test('structure conflict requires another preview and an independent command', async () => {
  const sent: KnowledgeRestoreIntent[] = [];
  let previews = 0;
  const visit = new KnowledgeRestoreVisit(
    address,
    operations({
      preview: async () => ({
        state: 'ready',
        preview: { kind: 'document', ...preview, structureRevisionId: id(++previews + 20) },
      }),
      restore: async (intent) => {
        sent.push(intent);
        return sent.length === 1
          ? { state: 'conflict' }
          : { state: 'acknowledged', receipt: { kind: 'document', value: receipt } };
      },
    }),
  );
  const disconnect = visit.connect();
  await visit.select(file);
  await visit.confirm();
  await visit.retry();
  expect(visit.snapshot().restore.phase).toBe('conflict');
  expect(sent).toHaveLength(1);
  await visit.reviewAgain();
  expect(visit.snapshot().restore.phase).toBe('review');
  expect(sent).toHaveLength(1);
  await visit.confirm();
  expect(sent[1]?.selection).toEqual({ kind: 'document', expectedStructureRevisionId: id(22) });
  expect(sent[0]?.idempotencyKey).not.toBe(sent[1]?.idempotencyKey);
  expect(sent[0]?.bytes).toBe(sent[1]?.bytes);
  disconnect();
});

test('visit retires in-flight previews and revokes saved backup bytes on exposure replacement', async () => {
  let retire: () => void = () => {};
  let finishPreview: (result: KnowledgeRestorePreviewResult) => void = () => {};
  const finished = new Promise<KnowledgeRestorePreviewResult>((resolve) => {
    finishPreview = resolve;
  });
  let reads = 0;
  let saved = 0;
  let disposed = 0;
  const visit = new KnowledgeRestoreVisit(
    address,
    operations({
      subscribeRetirement: (callback) => {
        retire = callback;
        return () => {};
      },
      preview: async () => {
        reads++;
        return finished;
      },
      backup: async () => ({ state: 'ready', bytes: JSON.stringify(backup) }),
    }),
    () => ({
      save: () => {
        saved++;
      },
      dispose: () => {
        disposed++;
      },
    }),
  );
  visit.connect();
  await visit.exportBackup();
  expect(saved).toBe(1);
  let opened = false;
  await visit.select({
    size: knowledgeRestoreMaxBytes('document') + 1,
    arrayBuffer: async () => {
      opened = true;
      return new ArrayBuffer(0);
    },
  });
  expect(opened).toBe(false);
  expect(visit.snapshot().restore).toEqual({ phase: 'error', reason: 'too-large' });
  const buffer = await file.arrayBuffer();
  const pending = visit.select({ size: buffer.byteLength, arrayBuffer: async () => buffer });
  await Promise.resolve();
  expect(reads).toBe(1);
  retire();
  finishPreview({ state: 'ready', preview: { kind: 'document', ...preview } });
  await pending;
  visit.saveAgain();
  expect(visit.snapshot()).toEqual({ retired: true, restore: { phase: 'idle' }, backup: { phase: 'idle' } });
  expect(saved).toBe(1);
  expect(disposed).toBe(1);
});
