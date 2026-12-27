import { expect, test } from 'bun:test';
import { platformRegistry, UI_LOCALES, validateComposition } from '@rezics/composition';
import {
  editorConfig,
  fromComposition,
  listOrderLabels,
  listTabChoices,
  bookSources,
  publishErrors,
  toComposition,
} from '../src/features/pages/editor-config.ts';

const works = {
  type: 'TypeList',
  props: { id: 'works', title: { en: 'Works' }, types: ['schema:Book'], sort: 'name', limit: 5 },
};
const sourcePage = { root: { props: {} }, content: [works] };
const config = editorConfig(platformRegistry, { locale: 'en', currentDocument: () => sourcePage });
const fields = (type: string) => (config.components as Record<string, { fields: Record<string, any> }>)[type]!.fields;
const document = {
  root: { props: { appearance: { density: 'compact' } } },
  content: [
    {
      type: 'Columns',
      props: {
        id: 'cols',
        split: 'even',
        start: [{ type: 'Heading', props: { id: 'left', text: { en: 'Left', ja: '左' }, level: 2 } }],
        end: [{ type: 'Statements', props: { id: 'facts', properties: ['schema:author', 'schema:genre'] } }],
      },
    },
    { type: 'SubjectList', props: { id: 'works', title: 'Works', property: 'schema:author', limit: 6 } },
  ],
};

test("the editor's fields come from the registry", () => {
  expect(Object.keys(config.components).sort()).toEqual(platformRegistry.components.map(({ type }) => type).sort());
  expect(fields('Heading').level).toMatchObject({
    type: 'select',
    options: [
      { label: '1', value: 1 },
      { label: '2', value: 2 },
      { label: '3', value: 3 },
      { label: '4', value: 4 },
    ],
  });
  expect(fields('Heading').text.type).toBe('object');
  expect(Object.keys(fields('Heading').text.objectFields)).toEqual([...UI_LOCALES]);
  expect(fields('Heading').text.objectFields.ja).toMatchObject({ type: 'textarea', label: '日本語' });
  expect(fields('SubjectList').limit).toMatchObject({ type: 'number', min: 1, max: 24 });
  expect(fields('SubjectList').property).toMatchObject({ type: 'text' });
  expect(fields('Statements').properties).toMatchObject({ type: 'array' });
  expect(fields('Columns').start).toMatchObject({ type: 'slot' });
  expect(fields('Columns').end).toMatchObject({ type: 'slot' });
  expect((config.root as { fields: Record<string, { type: string }> }).fields.density?.type).toBe('select');
  for (const component of platformRegistry.components) {
    const node = { type: component.type, props: { id: 'x', ...config.components[component.type]!.defaultProps } };
    // A feed always requires a declared source on the same page.
    const data = fromComposition(component.type === 'BookFeed' ? sourcePage : { root: { props: {} }, content: [] });
    data.content.push(node);
    expect(publishErrors(platformRegistry, data)).toEqual([]);
  }
});

test('an edited page becomes a composition document', () => {
  const data = fromComposition(document);
  const edited = {
    ...data,
    zones: {},
    root: { ...data.root, props: { ...data.root.props, title: 'ignored' } },
  };
  const back = toComposition(edited);
  expect(back.content).toEqual(document.content);
  expect(Object.keys(back).sort()).toEqual(['content', 'root']);
  expect(validateComposition(platformRegistry, back)).toEqual([]);
  const blanks = toComposition(
    fromComposition({
      root: { props: {} },
      content: [{ type: 'Heading', props: { id: 'h', text: { en: 'Hi', fr: '' }, level: 3 } }],
    }),
  );
  expect(blanks.content[0]!.props.text).toEqual({ en: 'Hi', fr: '' });
});

test('publishing refuses a document the platform would refuse', () => {
  expect(publishErrors(platformRegistry, fromComposition(document))).toEqual([]);
  const hostile = fromComposition({
    root: { props: {} },
    content: [
      { type: 'Heading', props: { id: 'h', text: { en: '<script>alert(1)</script>' }, level: 2 } },
      { type: 'SubjectList', props: { id: 'l', title: 'x', property: 'javascript:alert', limit: 99 } },
    ],
  });
  const errors = publishErrors(platformRegistry, hostile);
  expect(errors.map(({ pointer }) => pointer)).toEqual(
    expect.arrayContaining(['/content/0/props/text/en', '/content/1/props/limit']),
  );
  expect(errors.length).toBeGreaterThanOrEqual(2);
});

test('inserting list groups gives each group its own active list and preserves the selected order through reload', () => {
  const insert = (id: string) => ({ type: 'ListTabs', props: { id, ...config.components.ListTabs!.defaultProps } });
  const data = fromComposition(sourcePage);
  data.content.push(insert('one'), insert('two'));
  const page = toComposition(data);
  expect(validateComposition(platformRegistry, page)).toEqual([]);
  const group = page.content[1]!.props;
  const lists = group.children as { props: { id: string; sort: string; title: Record<string, string> } }[];
  const first = lists[0]!.props;
  const second = lists[1]!.props;
  expect(lists.map(({ props }) => props.sort)).toEqual(['name', 'collections']);
  for (const locale of UI_LOCALES) {
    const labels = listOrderLabels(locale);
    expect(first.title[locale]).toBe(labels.name);
    expect(second.title[locale]).toBe(labels.collections);
    expect(labels.name.trim()).not.toBe('');
    expect(labels.collections.trim()).not.toBe('');
    expect(labels.name).not.toBe(labels.collections);
  }
  expect(group.active).toBe(first.id);
  expect(group.active).not.toBe(page.content[2]!.props.active);
  first.title.en = 'My shelf';
  first.sort = 'collections';
  group.active = second.id;
  expect(toComposition(fromComposition(page))).toEqual(page);
  group.active = 'works';
  expect(validateComposition(platformRegistry, page)).toContainEqual({
    pointer: '/content/1/props/active',
    code: 'invalid',
  });
});

test('a new group keeps the draft list type and predicate while the picker excludes geographic children', () => {
  const filter = { statement: { property: 'rezics:distributedOn', in: ['0193cb00-0001-7000-8000-000000000001'] } };
  const types = ['schema:VideoGame', 'schema:SoftwareApplication'];
  const source = { type: 'TypeList', props: { id: 'store', title: 'Store', types, filter, sort: 'name', limit: 6 } };
  const page = { root: { props: {} }, content: [source] };
  const editor = editorConfig(platformRegistry, { locale: 'en', currentDocument: () => page });
  const draft = fromComposition(page);
  const props = { ...editor.components.ListTabs!.defaultProps, id: 'order' };
  draft.content.push({ type: 'ListTabs', props });
  const saved = toComposition(draft);
  expect(validateComposition(platformRegistry, saved)).toEqual([]);
  expect(bookSources(platformRegistry, saved, 'en')).toEqual([]);
  expect(saved.content[1]!.props.children).toMatchObject([{ props: { types, filter } }, { props: { types, filter } }]);
  const children = fromComposition(saved).content[1]!.props.children as { props: Record<string, unknown> }[];
  expect(listTabChoices(children, 'en').map(({ value }) => value)).toEqual(children.map(({ props }) => props.id));
  children[0]!.props.geo = JSON.stringify({ window: { kind: 'radius', center: [0, 0], radiusMeters: 500 } });
  expect(listTabChoices(children, 'en').map(({ value }) => value)).toEqual([children[1]!.props.id]);
});

test('a Book feed binds a live independent source at insertion and never substitutes a removed source on reload', () => {
  const page = { root: { props: {} }, content: [works] };
  const editor = editorConfig(platformRegistry, { locale: 'en', currentDocument: () => page });
  const insert = () => ({ type: 'BookFeed', props: { id: 'recent', ...editor.components.BookFeed!.defaultProps } });
  const data = fromComposition(page);
  data.content.push(insert());
  expect(data.content[1]!.props.source).toBe('works');
  const saved = toComposition(data);
  expect(validateComposition(platformRegistry, saved)).toEqual([]);
  expect(toComposition(fromComposition(saved))).toEqual(saved);

  page.content[0] = { ...works, props: { ...works.props, id: 'another' } };
  expect(insert().props).toMatchObject({ source: 'another' });
  saved.content[0] = page.content[0];
  expect(publishErrors(platformRegistry, fromComposition(saved))).toContainEqual({
    pointer: '/content/1/props/source',
    code: 'invalid',
  });

  page.content = [];
  const missing = fromComposition(page);
  missing.content.push(insert());
  expect(publishErrors(platformRegistry, missing)).toContainEqual({
    pointer: '/content/0/props/source',
    code: 'invalid',
  });
});

test('moving editorial entries keeps all note translations bound to the stable entry ID', () => {
  const item = (id: string, workId: string, note: Record<string, string>) => ({ id, workId, note });
  const left = item('left', '018f0000-0000-7000-8000-00a000000001', { en: 'First.', it: 'Primo.' });
  const right = item('right', '018f0000-0000-7000-8000-00a000000002', { ja: '次。' });
  const data = fromComposition({
    root: { props: {} },
    content: [{ type: 'BookEditorial', props: { id: 'picks', section: 'featured', entries: [left, right] } }],
  });
  data.content[0]!.props.entries = [right, left];
  expect(publishErrors(platformRegistry, data)).toEqual([]);
  expect(toComposition(data).content[0]!.props.entries).toEqual([right, left]);
});
