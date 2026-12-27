import { expect, test } from 'bun:test';
import { documentText, fromPlainText, normalizeDocument } from '@rezics/document';
import { memoChange, type MemoDetail } from '../src/knowledge/memo';
import { readMemoExport, type MemoSelection } from '../src/knowledge/memo-export';
import type { PortableMemos } from '../src/knowledge/memo-portable-format';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
function selected(n: number): MemoSelection {
  return {
    memoId: id(n),
    revisionId: id(n + 10),
    versionId: id(n + 20),
    createdAt: '2026-10-01T18:00:00.000Z',
    originalCapturedAt: null,
    savedAt: '2026-10-03T08:00:00.000Z',
    excerpt: 'Short excerpt',
  };
}
const current = () => true;
const ignore = () => {};
const saved: MemoDetail = {
  ...selected(1),
  pinned: true,
  tags: ['Harbor'],
  links: [{ id: id(100), title: 'Private association' }, null],
  body: normalizeDocument({
    ...fromPlainText(''),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: id(40) },
          content: [
            { type: 'mention', attrs: { accountId: id(101) } },
            {
              type: 'text',
              text: ' 波',
              marks: [{ type: 'italic' }, { type: 'link', attrs: { href: 'https://example.invalid/hidden' } }],
            },
          ],
        },
      ],
    },
  }),
};

test('memo export retains the text and emphasis without leaking inline or resolved targets', async () => {
  const output = await readMemoExport(
    {
      current,
      can: current,
      read: async (request) => {
        expect(request).toEqual({ kind: 'read', memoId: saved.memoId, resolveLinks: false });
        return { state: 'detail', detail: saved };
      },
    },
    [selected(1)],
    current,
    ignore,
  );
  if (!output || !('files' in output) || !output.files.json) throw new Error('Missing memo export');
  expect(output.files.txt?.content).toBe('@ 波');
  const { content, bytes } = output.files.json;
  expect(bytes).toBe(new TextEncoder().encode(content).length);
  const { memos } = JSON.parse(content) as PortableMemos;
  expect(content).not.toMatch(/hidden|accountId|Private association|Short excerpt|subjectIds/);
  expect(memos[0]).not.toHaveProperty('originalCapturedAt');
  expect(documentText(memos[0]!.body)).toBe('@ 波');
  expect(memos[0]!.body.doc.content![0]!.content!.at(-1)?.marks).toEqual([{ type: 'italic' }]);
  expect(memos[0]).toMatchObject({ versionId: saved.versionId, pinned: true, tags: ['Harbor'] });
});

test('a selected original instant survives private JSON export and is accepted only on a new copy', async () => {
  const originalCapturedAt = '2025-10-26T01:30:00.123Z';
  const detail = { ...saved, originalCapturedAt };
  const access = { current, can: current, read: async () => ({ state: 'detail' as const, detail }) };
  const review = await readMemoExport(access, [{ ...selected(1), originalCapturedAt }], current, ignore);
  if (!review || !('files' in review) || !review.files.json) throw new Error('Missing dated memo');
  const { memos } = JSON.parse(review.files.json.content) as PortableMemos;
  const copy = memos[0]!;
  expect(copy).toMatchObject({ createdAt: saved.createdAt, savedAt: saved.savedAt, originalCapturedAt });
  const create = { kind: 'create', body: copy.body };
  expect(memoChange(create)).not.toHaveProperty('originalCapturedAt');
  expect(memoChange({ ...create, originalCapturedAt: copy.originalCapturedAt })).toMatchObject({ originalCapturedAt });
  expect(() => memoChange({ ...create, originalCapturedAt: '2025-02-29T01:30:00.123Z' })).toThrow();
  expect(() =>
    memoChange({ ...create, kind: 'revise', memoId: id(1), expectedVersionId: id(2), originalCapturedAt }),
  ).toThrow();
  expect(await readMemoExport(access, [selected(1)], current, ignore)).toEqual({ reason: 'changed', index: 0 });
});

test('retirement during a memo read discards the partial selection and stops before the next request', async () => {
  let live = true;
  const reads: string[] = [];
  const output = await readMemoExport(
    {
      current: () => live,
      can: current,
      read: async (query) => {
        if (query.kind !== 'read') throw new Error('Unexpected list request');
        reads.push(query.memoId);
        const detail = { ...saved, ...selected(reads.length) };
        if (reads.length === 2) live = false;
        return { state: 'detail', detail };
      },
    },
    [selected(1), selected(2), selected(3)],
    current,
    ignore,
  );
  expect(reads).toEqual([id(1), id(2)]);
  expect(output).toBeNull();
});
