import { expect, test } from 'bun:test';
import { documentText } from '@rezics/document';
import type { MemoIntent } from '../src/knowledge/memo';
import { importBody, previewMemoImport } from '../src/knowledge/memo-import-preview';
import { MemoImportVisit } from '../src/knowledge/memo-import-visit';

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
  expect(first).toMatchObject({ attachment: true, archived: true, created: date });
  expect(documentText(importBody(first!, false))).toBe('First line');
  expect(documentText(importBody(first!, true))).toBe('First line\nfirst.md · ' + date);
  expect(second?.issue).toBe('pair');
  expect(second?.preview).toBeUndefined();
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
  visit.includeSource(true);
  visit.select(visit.visible(), true);
  await visit.save(ignore);
  visit.includeSource(false);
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
