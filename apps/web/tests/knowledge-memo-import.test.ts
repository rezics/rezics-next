import { expect, test } from 'bun:test';
import { documentText, fromMarkdown } from '@rezics/document';
import type { MemoIntent } from '../src/knowledge/memo';
import { importBody, previewMemoImport } from '../src/knowledge/memo-import-preview';
import { MemoImportVisit } from '../src/knowledge/memo-import-visit';
import { visitorDocument } from '../src/knowledge/memo-text-file';
import { memoPortableVersion } from '../src/knowledge/memo-portable-format';

const files = [new File(['First line'], 'first.md'), new File(['Later'], 'second.txt')];
const binding = { viewer: '0192f3a0-6c1e-7b2a-9d4e-000000000001', csrfToken: 'example', credential: 'example' };
const receipt = { memoId: 'memo', revisionId: 'revision', versionId: 'version' };
const ignore = () => {};
const allowed = () => true;
const read = async () => ({ state: 'unavailable' as const });

test('a Memos record cannot substitute another selected file or carry its external attachment into the body', async () => {
  const date = '2025-03-04T01:12:00Z';
  const metadata = (uid: string) =>
    new File(
      [
        JSON.stringify({
          uid,
          contentPath: 'memos/first.md',
          creator: 'illustrator',
          createTime: date,
          updateTime: date,
          state: 'ARCHIVED',
          visibility: 'PUBLIC',
          pinned: true,
          tags: ['  Field   notes ', 'field notes', 'Trips/Rail'],
          attachments: [{ externalLink: 'https://example.invalid/image' }],
        }),
      ],
      uid + '.json',
    );
  const review = await previewMemoImport(
    [metadata('second'), files[0]!, new File(['Second'], 'second.md'), metadata('first')],
    new AbortController().signal,
  );
  const [first, second] = review.rows;
  expect(first).toMatchObject({
    attachment: true,
    archived: true,
    created: date,
    organization: { pinned: true, tags: ['Field notes', 'Trips/Rail'] },
    omittedTags: { count: 1 },
  });
  expect(documentText(importBody(first!, false))).toBe('First line');
  expect(documentText(importBody(first!, true))).toBe('First line\nfirst.md · ' + date);
  expect(second?.issue).toBe('pair');
  expect(second?.preview).toBeUndefined();
});

test('Notes keeps exact formatting and sends only chosen filing details, even after a bad source label or date', async () => {
  const body = fromMarkdown('Keep **both** words.\n\n- Read *again*', 'text');
  const originalCapturedAt = '2024-10-02T09:15:00.000Z';
  const memo = () => ({
    memoId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    createdAt: '2025-03-04T01:12:00.000Z',
    savedAt: '2025-03-07T01:12:00.000Z',
    originalCapturedAt,
    tags: ['Ferry'],
    pinned: true,
    body,
  });
  const tags = Array.from({ length: 12 }, (_, i) => String(i));
  const memos = [
    memo(),
    memo(),
    { ...memo(), originalCapturedAt: '2024-02-31T00:00:00Z', tags: [false, ...tags, 'Extra'], pinned: 1 },
  ];
  const changes: MemoIntent['change'][] = [];
  const visit = new MemoImportVisit({
    current: allowed,
    can: allowed,
    read,
    prepare: async () => ({ state: 'ready', binding }),
    write: async ({ change }) => {
      changes.push(change);
      return { state: 'acknowledged', receipt };
    },
  });
  await visit.choose([new File([JSON.stringify({ version: memoPortableVersion, memos })], 'notes.json')]);
  const [first, second, last] = visit.visible();
  visit.select([first!], true);
  await visit.save(ignore);
  visit.option('organization', true);
  visit.option('dates', true);
  expect(visit.copy(first!)).toEqual({ source: false });
  expect(last).toMatchObject({
    invalidDate: true,
    invalidPin: true,
    omittedTags: { count: 2 },
    organization: { tags, pinned: false },
  });
  visit.select([second!, last!], true);
  visit.edit(last!, { tags, pinned: false, input: 'Extra' }, null);
  await visit.save(ignore);
  expect(changes).toHaveLength(1);
  visit.edit(last!, { tags: [], pinned: true, input: 'Extra' }, 'Extra');
  await visit.save(ignore);
  expect(changes).toEqual([
    { kind: 'create', body },
    { kind: 'create', body, tags: ['Ferry'], pinned: true, originalCapturedAt },
    { kind: 'create', body, tags: ['Extra'], pinned: true },
  ]);
});

test('a refused replay leaves only the original exact retry and never submits a later selection implicitly', async () => {
  const submitted: MemoIntent[] = [];
  let preparations = 0;
  const visit = new MemoImportVisit({
    current: allowed,
    can: allowed,
    read,
    prepare: async () => {
      preparations++;
      return { state: 'ready', binding };
    },
    write: async (intent) => {
      submitted.push(structuredClone(intent));
      if (submitted.length === 1) return { state: 'uncertain' };
      if (submitted.length === 2) return { state: 'rejected' };
      return { state: 'acknowledged', receipt };
    },
  });
  await visit.choose(files);
  visit.option('source', true);
  visit.select(visit.visible(), true);
  await visit.save(ignore);
  visit.option('source', false);
  await visit.save(ignore);
  expect(visit.snapshot().results.get(1)).toBe('uncertain');
  await visit.save(ignore);
  expect(submitted).toHaveLength(3);
  expect(preparations).toBe(1);
  expect(submitted[1]).toEqual(submitted[0]);
  expect(submitted[2]).toEqual(submitted[0]);
  expect(visit.snapshot().results.get(1)).toBe('saved');
  expect([...visit.snapshot().selected]).toEqual([2]);
});

test('stop during preparation keeps unsent text available only for the same admitted visit', async () => {
  let current = true;
  let writes = 0;
  let pending = 0;
  const visit: MemoImportVisit = new MemoImportVisit({
    current: () => current,
    can: allowed,
    read,
    prepare: async () => {
      pending++;
      if (pending === 2) visit.stop();
      if (pending === 3) current = false;
      return { state: 'ready', binding };
    },
    write: async () => {
      writes++;
      return { state: 'acknowledged', receipt };
    },
  });
  await visit.choose(files);
  visit.select(visit.visible(), true);
  await visit.save(ignore);
  expect(writes).toBe(1);
  expect([...visit.snapshot().selected]).toEqual([2]);
  await visit.save(ignore);
  expect(pending).toBe(3);
  expect(writes).toBe(1);
  expect(visit.snapshot().review).toBeUndefined();
});

test('a failed read beyond twenty identical openings retries the same candidate and finds the exact copy', async () => {
  const excerpt = 'x'.repeat(160);
  const createdAt = '2026-03-09T03:59:59.000Z';
  const summaries = Array.from({ length: 21 }, (_, i) => ({
    ...receipt,
    memoId: String(i),
    createdAt,
    originalCapturedAt: null,
    savedAt: createdAt,
    deletedAt: null,
    restoreUntil: null,
    pinned: false,
    tags: [],
    excerpt,
  }));
  let older = 0;
  const visit = new MemoImportVisit({
    current: allowed,
    can: allowed,
    prepare: read,
    write: read,
    read: async (query) => {
      if (query.kind === 'active') {
        if (!query.cursor) return { state: 'page', page: { items: summaries.slice(0, 20), next: 'older' } };
        if (query.cursor !== 'older' || ++older === 2) return { state: 'unavailable' };
        return { state: 'page', page: { items: summaries.slice(20), next: null } };
      }
      if (query.kind !== 'read' || query.resolveLinks !== false) return { state: 'unavailable' };
      const body = fromMarkdown(excerpt + (query.memoId === '20' ? 'east' : 'west'), 'text');
      return { state: 'detail', detail: { ...summaries[Number(query.memoId)]!, body, links: [] } };
    },
  });
  await visit.choose([new File([excerpt + 'east'], 'crossing.txt')]);
  const row = visit.visible()[0]!;
  const match = () => visit.snapshot().comparison?.matches.get(row.number);
  await visit.compare();
  await visit.compare();
  await visit.check(row);
  for (let i = 1; i < 20; i++) await visit.check(row, true);
  await visit.check(row, true);
  expect(match()).toMatchObject({ position: 20, total: 21, interrupted: true, current: { check: 'different' } });
  await visit.check(row, true);
  expect(match()).toMatchObject({ position: 21, total: 21, current: { check: 'same' } });
});

test('visitor link approval cannot transfer to another file or change a pending private create', async () => {
  const href = 'https://example.org/pier?day=7';
  const draft = fromMarkdown('**Chart** for [North Pier](' + href + ')', 'text');
  expect(visitorDocument(draft, false)?.file.text).not.toContain(href);
  const file = visitorDocument(draft, true)!.file;
  if (file.state !== 'ready') throw new Error('Missing visitor file');
  const writes: MemoIntent[] = [];
  const visit = new MemoImportVisit({
    current: allowed,
    can: allowed,
    read,
    prepare: async () => ({ state: 'ready', binding }),
    write: async (intent) => {
      writes.push(intent);
      return writes.length === 1 ? { state: 'uncertain' } : { state: 'acknowledged', receipt };
    },
  });
  const original = new File([file.bytes], file.filename);
  await visit.choose([original]);
  const [row] = visit.visible();
  expect(JSON.stringify(row!.preview)).not.toContain(href);
  visit.option('links', true);
  visit.select([row!], true);
  await visit.save(ignore);
  visit.option('links', false);
  await visit.save(ignore);
  expect(writes[1]).toEqual(writes[0]!);
  expect(JSON.stringify(writes[1]!.change)).toContain(href);
  visit.clear();
  await visit.choose([original]);
  expect(visit.snapshot().options.links).toBe(false);
  visit.clear();
  await visit.choose([new File([file.text.replace('day=7', 'session=example')], file.filename)]);
  expect(visit.visible()[0]?.issue).toBe('invalid');
});
