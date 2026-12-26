import { expect, test } from 'bun:test';
import { platformRegistry, UI_LOCALES, validateComposition } from '@rezics/composition';
import { editorConfig, fromComposition, toComposition } from '../src/features/pages/editor-config.ts';

const config = editorConfig(platformRegistry, { locale: 'en' });
const fields = (type: string, editor = config) =>
  (editor.components as Record<string, { fields: Record<string, any> }>)[type]!.fields;

test('the editor keeps local section links optional and preserves localized titles', () => {
  const section = config.components.Section!;
  expect(section.fields?.title).toBeDefined();
  expect(section.fields?.moreRoute).toBeDefined();
  expect(section.defaultProps).not.toHaveProperty('moreRoute');
  const page = {
    root: { props: {} },
    content: [
      {
        type: 'Section',
        props: { id: 'books', title: { en: 'Books', 'zh-Hant': '書籍' }, moreRoute: 'books', children: [] },
      },
    ],
  };
  expect(toComposition(fromComposition(page))).toEqual(page);
});

test('the editor edits link lists and type lists', () => {
  const links = fields('LinkGrid').links;
  expect(links).toMatchObject({ type: 'array', min: 1, max: 12 });
  expect(links.arrayFields.href).toMatchObject({ type: 'text' });
  expect(Object.keys(links.arrayFields.label.objectFields)).toEqual([...UI_LOCALES]);
  expect(fields('TypeList').types).toMatchObject({ type: 'array' });
  expect(fields('TypeList').sort.options.map(({ value }: { value: string }) => value)).toEqual(['name', 'collections']);
  const document = {
    root: { props: {} },
    content: [
      {
        type: 'LinkGrid',
        props: { id: 'g', links: [{ label: { en: 'Books', fr: '' }, href: '/search?type=schema%3ABook' }] },
      },
      { type: 'TypeList', props: { id: 't', title: { en: 'Books' }, types: ['schema:Book'], sort: 'name', limit: 6 } },
    ],
  };
  const back = toComposition(fromComposition(document));
  expect(back.content[0]!.props.links).toEqual(document.content[0]!.props.links);
  expect(back.content[1]).toEqual(document.content[1]);
  expect(validateComposition(platformRegistry, back)).toEqual([]);
});

test('only Zone editors offer the optional count label, and clearing all translations removes it', () => {
  const zone = editorConfig(platformRegistry, { locale: 'en', surface: 'zone' });
  expect(fields('TypeList').statisticLabel).toBeUndefined();
  expect(fields('TypeList', zone).statisticLabel).toMatchObject({ type: 'object' });
  const document = {
    root: { props: {} },
    content: [
      {
        type: 'TypeList',
        props: {
          id: 'works',
          title: 'All books',
          types: ['schema:Book'],
          sort: 'name',
          limit: 6,
          statisticLabel: { en: 'Books', 'zh-Hant': '書籍' },
        },
      },
    ],
  };
  const draft = fromComposition(document);
  expect(toComposition(draft)).toEqual(document);
  draft.content[0]!.props.statisticLabel = { en: '', 'zh-Hant': '' };
  expect(toComposition(draft).content[0]!.props).not.toHaveProperty('statisticLabel');
});
