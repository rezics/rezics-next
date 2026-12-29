import { expect, test } from 'bun:test';
import { platformRegistry } from '@rezics/composition';
import { renderToStaticMarkup } from 'react-dom/server';
import { BookFeedSummary, TypeListDraft } from '../src/features/pages/book-canvas';
import { bookSources, listTabChoices, fromComposition } from '../src/features/pages/editor-config';
import { m } from '../src/paraglide/messages.js';

const list = (id: string, title: string) => ({
  type: 'TypeList',
  props: { id, title: { en: title }, types: ['schema:Book'], sort: 'collections', limit: 24, paged: true },
});
const entry = list('novels', 'Fiction');
const feed = { id: 'feed', title: { en: 'New chapters' }, order: 'latestChapters', source: 'novels', limit: 5 };
const group = {
  type: 'ListTabs',
  props: { id: 'tabs', title: 'Browse', active: 'novels', children: [entry, { type: 'BookFeed', props: feed }] },
};

test('the canvas follows source renames and never substitutes a different list when the original moves into tabs', () => {
  const en = { locale: 'en' as const };
  const render = (content: (typeof entry | typeof group)[]) =>
    renderToStaticMarkup(
      <BookFeedSummary
        input={feed}
        locale="en"
        sources={bookSources(platformRegistry, { root: { props: {} }, content }, 'en')}
      />,
    );
  const initial = render([entry]);
  expect(initial).toContain('Fiction');
  expect(initial).not.toContain('novels');
  expect(render([entry, list('another', 'Fiction')])).toContain('Fiction · novels');
  expect(initial).toContain(m.bd_order_chapters({}, en));
  expect(initial).not.toContain('href=');
  expect(render([list('novels', 'Stories')])).toContain('Stories');
  const missing = render([group, list('other', 'Fiction')]);
  expect(missing).toContain(m.bd_order_choose_source({}, en));
  expect(missing).not.toContain('Fiction');
  expect(render([group])).toContain(m.bd_order_add_source({}, en));
  const draft = fromComposition({ root: { props: {} }, content: [group] });
  expect(listTabChoices(draft.content[0]!.props.children, 'en').map(({ value }) => value)).toEqual(['novels', 'feed']);
});

test('the canvas shows authored types, effective page size and collection order across topics', () => {
  const zh = { locale: 'zh-Hant' as const };
  const render = (type: string) =>
    renderToStaticMarkup(
      <TypeListDraft input={{ ...entry.props, types: [{ value: type }] }} locale="zh-Hant" fallback="Other list" />,
    );
  expect(render('schema:Book')).toContain(m.bd_canvas_collections({}, zh));
  const edition = render('bf:Instance');
  expect(edition).toContain(m.bd_canvas_page({}, zh));
  expect(edition).toContain('>12<');
  expect(render('schema:VideoGame')).toContain(m.discover_games({}, zh));
  expect(render('schema:Person')).toContain('schema:Person');
});
