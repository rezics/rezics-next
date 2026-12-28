import { expect, test } from 'bun:test';
import { documentVersion, parseDocument } from '@rezics/document';
import { findSnapshotPassages } from '@rezics/editor';
import { referencePassage, referenceSearchBody } from './manuscript-reference-passage';

test('Reference finds a split reading before the first editable match and stops at a hard break', () => {
  const text = (value: string) => ({ type: 'text', text: value });
  const ruby = (base: string, rt: string) => ({ type: 'ruby', attrs: { rt, position: 'over' }, content: [text(base)] });
  const body = parseDocument({
    version: documentVersion,
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'pier' },
          content: [text('她赶上了'), ruby('渡', 'dù'), ruby('船', 'chuán'), text('。渡船开了。')],
        },
        {
          type: 'paragraph',
          attrs: { id: 'sign' },
          content: [ruby('渡', 'dù'), { type: 'hardBreak' }, ruby('船', 'chuán')],
        },
      ],
    },
  });
  const search = referenceSearchBody(body);
  const first = findSnapshotPassages(search, '渡船', 0, 1);
  const second = findSnapshotPassages(search, '渡船', first.next!, 1);
  expect(referencePassage(body, '渡船', first.passages[0]!)?.passage.offset).toBe(4);
  expect(referencePassage(body, '渡船', second.passages[0]!)?.passage.offset).toBe(7);
  expect(second.next).toBeNull();
  expect(findSnapshotPassages(body, '渡船', 0, 2).passages.map((hit) => hit.after)).toEqual(['开了。']);
});
