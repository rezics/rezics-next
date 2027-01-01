import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import * as start from '../.storybook/react-start';
import type { FolderRecord } from '../src/knowledge/folder-record';
import type { KnowledgeNavigationRequest } from '../src/knowledge/navigation-read';
import type { KnowledgePrivateAddress } from '../src/knowledge/private-knowledge';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
afterAll(() => mock.restore());

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const notebookId = id(1);
const subjectId = id(2);
const expected = { viewer: id(3), csrfToken: 'example' };
const path = 'Index.md';
const text = 'The ferry leaves at dawn.';
const body = fromPlainText(text, 'blocks');
const unrelated = fromPlainText('Earlier survey', 'blocks');
const source = { name: 'Harbour', notes: [{ path, body, source: text, links: [] }], skipped: [] };
const receipt = (n: number) => ({
  notebookId, documentId: id(n + 10000), placementId: id(n + 30000), revisionId: id(n + 50000), structureRevisionId: id(4),
});
function notebook() {
  return {
    total: 129, unshared: true, structureRevisionId: id(4), current: true,
    matches: new Set<number>(), moved: 0, edited: 0, interrupt: 0,
    windows: [] as number[], probes: [] as number[],
  };
}
let book = notebook();
beforeEach(() => {
  book = notebook();
});
const server = await import('../src/knowledge/private-server');
mock.module('../src/knowledge/private-server', () => ({
  ...server,
  readKnowledgeNotebookMetadataVisit: async () => ({
    state: 'ready', metadata: { notebookId, subjectId, unshared: book.unshared, title: 'Harbour' },
  }),
  readKnowledgeNavigationVisit: async ({ data }: { data: { request: KnowledgeNavigationRequest } }) => {
    const start = Number(data.request.cursor ?? 0);
    book.windows.push(start);
    const placements = Array.from({ length: Math.min(20, book.total - start) }, (_, i) => {
      const n = start + i + 1;
      const { placementId, documentId } = receipt(n);
      return { placementId, documentId, position: String(n), title: 'Index', parentPlacementId: null };
    }).filter(({ placementId }) => placementId !== receipt(book.moved).placementId);
    return {
      state: 'ready',
      page: {
        kind: 'outline', notebookId, structureRevisionId: book.structureRevisionId,
        parentPlacementId: null, placements, next: start + 20 < book.total ? String(start + 20) : null,
      },
    };
  },
  readKnowledgePrivateVisit: async ({ data }: { data: { address: KnowledgePrivateAddress } }) => {
    const n = Number(data.address.documentId.slice(-12)) - 10000;
    book.probes.push(n);
    if (book.interrupt === n) return { state: 'unavailable', status: 503 };
    const { placementId, revisionId } = receipt(n);
    return {
      state: 'ready', ...expected,
      head: {
        ...data.address, accountId: expected.viewer, title: 'Index', revisionId: book.edited === n ? id(5) : revisionId,
        body: book.matches.has(n) ? body : unrelated,
        placement: { placementId, structureRevisionId: book.structureRevisionId, notebookSubjectId: subjectId },
      },
    };
  },
}));
const { folderFingerprint } = await import('../src/knowledge/folder-record');
const { checkFolderPages, recoverFolder, readFolderOriginal } = await import('../src/knowledge/folder-recovery');
const { fingerprint } = (await folderFingerprint(body))!;
function check(at?: number, local = source, window?: { scope: AbortSignal; pause: AbortSignal }) {
  const record: FolderRecord = {
    format: 'rezics-folder-1', viewer: expected.viewer, notebookId, subjectId, files: [path],
    pages: [{ path, fingerprint, ...(at ? { receipt: receipt(at) } : {}) }],
  };
  return recoverFolder(record, local, expected, () => book.current, () => {}, undefined, window);
}

test('a receipt needs its exact parent edge but no later siblings', async () => {
  book.total = 10241;
  book.matches.add(1);
  const first = await check(1).next();
  expect(first.done && first.value.verified.get(path)).toEqual(receipt(1));
  expect(book.windows).toEqual([0, 0]);
  expect(book.probes).toEqual([1]);

  book.total = 2;
  book.moved = 1;
  const moved = await check(1).next();
  expect(moved.done && moved.value.findings.get(path)).toBe('moved');
  expect(moved.done && moved.value.verified.size).toBe(0);
});

test('after 512 windows the last receipt and its comparison both use the exact later page', async () => {
  book.total = 10241;
  book.matches.add(book.total);
  const local = { ...source, notes: [{ ...source.notes[0]!, source: 'The ferry leaves at noon.' }] };
  const scan = check(book.total, local);
  expect(await scan.next()).toEqual({ done: false, value: { examined: 10240, interrupted: false } });
  expect(book.probes).toHaveLength(0);
  const final = await scan.next();
  if (!final.done) throw new Error('Missing comparison');
  expect(final.value.findings.get(path)).toBe('changed');
  book.windows.length = 0;
  const original = await readFolderOriginal(final.value, local, path, expected, () => true);
  expect(original.text).toBe(text);
  expect(book.windows).toEqual([0, 10240, 0]);
});

test('a paused check resumes across 128 namesakes without asking again inside the same page', async () => {
  book.matches.add(129);
  const window = { scope: new AbortController().signal, pause: AbortSignal.abort() };
  const scan = check(undefined, source, window);
  const run = () => checkFolderPages(scan, window, () => book.current);
  expect(await run()).toEqual({ done: false, value: { examined: 0, interrupted: false } });
  expect(book.windows).toHaveLength(0);
  window.pause = new AbortController().signal;
  const final = await run();
  expect(final.done && final.value.verified.get(path)).toEqual(receipt(129));
  expect(book.probes).toEqual(Array.from({ length: 129 }, (_, index) => index + 1));
});

test('slow reads pause inside a sibling page and resume with the first unchecked namesake', async () => {
  book.total = 2;
  book.matches.add(2);
  const window = { scope: new AbortController().signal, pause: new AbortController().signal };
  const scan = check(undefined, source, window);
  // Destination, first sibling page and one probe consume the whole active read allowance.
  let clock = 0;
  const step = await checkFolderPages(scan, window, () => book.current, () => (clock += 15_000));
  expect(step).toEqual({ done: false, value: { examined: 1, interrupted: false } });
  expect(book.probes).toEqual([1]);
  const final = await checkFolderPages(scan, window, () => book.current);
  expect(final.done && final.value.verified.get(path)).toEqual(receipt(2));
  expect(book.probes).toEqual([1, 2]);
  expect(book.windows).toEqual([0, 0, 0]);
});

test.each(['duplicate', 'edit', 'structure', 'sharing', 'retirement'])(
  'a partial match cannot survive %s during retry',
  async (change) => {
    book.total = 2;
    book.matches.add(1);
    book.interrupt = 2;
    const window = { scope: new AbortController().signal, pause: new AbortController().signal };
    const scan = check(undefined, source, window);
    expect(await checkFolderPages(scan, window, () => book.current)).toEqual({
      done: false, value: { examined: 1, interrupted: true },
    });
    book.interrupt = 0;
    if (change === 'duplicate') book.matches.add(2);
    if (change === 'edit') book.edited = 1;
    if (change === 'structure') book.structureRevisionId = id(6);
    if (change === 'sharing') book.unshared = false;
    if (change === 'retirement') book.current = false;
    await expect(scan.next()).rejects.toThrow();
    if (change === 'edit') expect(book.probes).toEqual([1, 2, 2, 1]);
  },
);
