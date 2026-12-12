import { expect, test } from 'bun:test';
import { platformRegistry, validateComposition } from '@rezics/composition';
import { fromComposition, toComposition } from '../src/features/pages/editor-config';
import { planReleaseTabs } from '../src/features/zones/editor/book-releases';

const list = (id: string, type = 'schema:Book') => ({
  type: 'TypeList',
  props: { id, title: { en: 'Fiction' }, types: [type], sort: 'name', limit: 6 },
});
const page = {
  root: { props: {} },
  content: [list('other'), { type: 'Stack', props: { id: 'stack', gap: 'md', children: [list('works')] } }],
};

test('chapter tabs use the chosen nested Work list and survive one Puck round trip without rebinding', () => {
  const data = fromComposition(page);
  const planned = planReleaseTabs(toComposition(data), 'works');
  if (planned.kind !== 'insert') throw new Error(planned.kind);
  const { group } = planned;
  const { active, children } = group.props;
  expect(children.map(({ props }) => props.order)).toEqual(['latestChapters', 'updated', 'newSerials']);
  expect(children.every(({ props }) => props.source === 'works' && props.limit === 6)).toBe(true);
  expect(children[0]!.props.id).toBe(active);
  expect(children[0]!.props.title['zh-Hant']).toBe('最新章節');
  expect(new Set([group.props.id, ...children.map(({ props }) => props.id)]).size).toBe(4);
  const document = toComposition({ ...data, content: [...data.content, group] });
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(document.content.slice(0, 2)).toEqual(page.content);
  expect(planReleaseTabs(document, 'works')).toEqual({ kind: 'existing', id: group.props.id });
  expect(planReleaseTabs(document, 'other').kind).toBe('insert');
  expect(data.content).toHaveLength(2);
});

test('chapter tabs never select a replacement list or insert over the page limit', () => {
  const draft = (content: ReturnType<typeof list>[]) => ({ root: { props: {} }, content });
  expect(planReleaseTabs(draft([list('other')]), 'works').kind).toBe('missing');
  expect(planReleaseTabs(draft([list('works', 'bf:Instance')]), 'works').kind).toBe('missing');
  const over = draft(Array.from({ length: 256 }, (_, i) => list('list-' + i)));
  expect(planReleaseTabs(over, 'list-0').kind).toBe('limit');
});
