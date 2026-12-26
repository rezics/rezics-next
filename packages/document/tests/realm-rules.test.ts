// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { documentVersion, type DocumentNode, type DocumentSnapshot } from '../src/index.ts';
import { isRealmRuleBlockId, realmRuleSections } from '../src/realm-rules.ts';

const text = (value: string): DocumentNode => ({ type: 'text', text: value });
const heading = (id: string, value: string, level = 2): DocumentNode => ({
  type: 'heading',
  attrs: { id, level },
  content: [text(value)],
});
const snapshot = (...content: DocumentNode[]): DocumentSnapshot => ({
  version: documentVersion,
  profile: 'text',
  doc: { type: 'doc', content },
});

test('report choices follow visible top-level sections, with distinct references for identical titles', () => {
  const concealed = { ...text('secret'), marks: [{ type: 'spoiler' }] };
  const rules = snapshot(
    heading('intro', 'Welcome', 1),
    heading('first', 'Citations'),
    { type: 'blockquote', attrs: { id: 'quote' }, content: [heading('nested', 'Quote accurately')] },
    heading('detail', 'Source', 3),
    { type: 'paragraph', attrs: { id: 'p' }, content: [text('Name the author.'), concealed] },
    { ...heading('hidden', ''), content: [concealed] },
    heading('aside', 'Not part of the first rule', 3),
    heading('second', 'Citations'),
    heading('end', 'Contact', 1),
    heading('footer', 'Not part of the second rule', 3),
  );
  expect(realmRuleSections(rules)).toEqual([
    { blockId: 'first', title: 'Citations', description: 'Quote accurately\nSource\nName the author.' },
    { blockId: 'second', title: 'Citations', description: '' },
  ]);
});

test('skip unaddressable rules without changing IDs or absorbing their text into another rule', () => {
  const pinned = heading('  one  ', 'One');
  const document = snapshot(pinned, heading('  ', 'Blank ID'), heading('details', 'Private details', 3));
  expect(realmRuleSections(document)).toEqual([{ blockId: '  one  ', title: 'One', description: '' }]);
  expect(realmRuleSections(snapshot(pinned, pinned))).toEqual([]);
  expect(realmRuleSections({ ...document, profile: 'blocks' })).toEqual([]);
  expect(realmRuleSections(snapshot(pinned, heading('big', '字'.repeat(22_000), 3)))).toEqual([]);
  expect(isRealmRuleBlockId('📖'.repeat(256))).toBe(true);
  for (const id of ['\0', '\udc00', 'a'.repeat(257)]) expect(isRealmRuleBlockId(id)).toBe(false);
});
