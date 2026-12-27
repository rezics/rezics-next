import { expect, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderSearch, HeaderSearchView } from '../src/search/header-search/header-search';
import { RecentSearchBinding } from '../src/session/recent-search-binding';
import { headerSearchAction } from '../src/search/header-search/authority';
import { initialHeaderSearchState, reduceHeaderSearchState } from '../src/search/header-search/state';
import type { SearchScope, SearchScopeKind } from '../src/search/header-search/types';
import { m } from '../src/paraglide/messages.js';
import { renderedDocument } from './support/rendered-document';

for (const kind of ['Library', 'Collection', 'Realm', 'Zone', 'Agent'] satisfies SearchScopeKind[]) {
  test(`${kind} scope remains removable without claiming unsupported search authority`, () => {
    const scope: SearchScope = { kind, id: 'context', name: 'Context' };
    const state = reduceHeaderSearchState(initialHeaderSearchState(scope), { type: 'focus' });
    const markup = renderToStaticMarkup(
      createElement(HeaderSearchView, { id: 'one', state, locale: 'en', region: null }),
    );
    expect(markup).toContain(m.header_search_remove_scope({ scope: scope.name }));
    expect(markup).toContain(m.header_search_scope_unavailable());
    expect(headerSearchAction('en', scope)).toBeUndefined();
    expect(markup.match(/role="combobox"/g) ?? []).toHaveLength(1);
    expect(markup).not.toContain('name="q"');
  });
}

test('an existing scoped route retains its own hidden context in a plain GET form', () => {
  const scope: SearchScope = {
    kind: 'Library',
    id: 'mine',
    name: 'Library',
    searchAction: '/ja/library?collection=reading',
  };
  const state = initialHeaderSearchState(scope);
  const markup = renderToStaticMarkup(
    createElement(HeaderSearchView, { id: 'one', state, locale: 'ja', region: null }),
  );
  expect(markup).toContain('action="/ja/library"');
  expect(markup).toContain('name="collection" value="reading"');
  expect(markup).toContain('name="q"');
  for (const searchAction of [
    'https://outside.invalid/search',
    '//outside.invalid/search',
    '/\\outside.invalid/search',
  ])
    expect(headerSearchAction('ja', { ...scope, searchAction })).toBeUndefined();
});

test('available route filters report active conditions while preserving the one query', () => {
  const state = reduceHeaderSearchState(initialHeaderSearchState(), { type: 'focus' });
  const markup = renderConnected(
    createElement(HeaderSearchView, {
      id: 'one',
      state,
      locale: 'en',
      region: { activeCount: 2, open() {} },
    }),
  );
  expect(markup).toContain(`${m.search_filters()} (2)`);
  expect(markup).not.toContain(m.header_search_filters_unavailable());
  expect(markup.match(/role="combobox"/g) ?? []).toHaveLength(1);
});

test('phone search exposes one named GET form in a modal dialog', () => {
  const state = reduceHeaderSearchState(initialHeaderSearchState(undefined, 'Prince'), { type: 'open-phone' });
  const markup = renderToStaticMarkup(
    createElement(HeaderSearchView, {
      id: 'phone',
      state,
      locale: 'en',
      region: null,
      fields: [['type', 'schema:Book']],
    }),
  );
  const document = renderedDocument(markup);
  const dialog = document.querySelector('[role=dialog][aria-modal=true]')!;
  expect(dialog.getAttribute('aria-label')).toBe(m.search_label());
  expect(document.querySelectorAll('form')).toHaveLength(1);
  const form = dialog.querySelector('form[role=search]')!;
  expect(form.getAttribute('aria-label')).toBe(m.search_label());
  expect(form.getAttribute('method')).toBe('get');
  expect(form.getAttribute('action')).toBe('/en/search');
  expect(form.querySelector<HTMLInputElement>('[name=type]')?.value).toBe('schema:Book');
  expect(form.querySelector<HTMLInputElement>('[name=q]')?.value).toBe('Prince');
  expect(form.querySelector('[type=submit]')).not.toBeNull();
});

test('desktop search stays nonmodal with one field as focus enters and leaves', () => {
  const rest = initialHeaderSearchState(undefined, 'Prince');
  const open = reduceHeaderSearchState(rest, { type: 'focus' });
  const closed = reduceHeaderSearchState(open, { type: 'outside' });
  for (const state of [rest, open, closed]) {
    const markup = renderToStaticMarkup(
      createElement(HeaderSearchView, { id: 'desktop', state, locale: 'en', region: null }),
    );
    const document = renderedDocument(markup);
    expect(document.querySelector('[role=dialog], [aria-modal=true]')).toBeNull();
    expect(document.querySelectorAll('form')).toHaveLength(1);
    const form = document.querySelector('form[role=search]')!;
    expect(form.getAttribute('aria-label')).toBe(m.search_label());
    expect(form.querySelectorAll('[role=combobox]')).toHaveLength(1);
    expect(form.querySelector<HTMLInputElement>('[name=q]')?.value).toBe('Prince');
    expect(document.querySelector('button[aria-controls]')?.getAttribute('aria-expanded')).toBe(String(state === open));
  }
});

test('closing the search panel keeps an overlong draft and hides its layout-changing feedback', () => {
  const query = 'x'.repeat(513);
  const open = reduceHeaderSearchState(initialHeaderSearchState(undefined, query), { type: 'focus' });
  const render = (state: typeof open) =>
    renderToStaticMarkup(
      createElement(HeaderSearchView, { id: 'desktop', state, locale: 'en', region: null, queryLimitError: true }),
    );
  const expanded = render(open);
  const collapsed = render(reduceHeaderSearchState(open, { type: 'escape' }));
  expect(expanded).toContain(m.search_query_limit_error());
  expect(expanded).toContain('aria-invalid="true"');
  expect(collapsed).toContain(`value="${query}"`);
  expect(collapsed).not.toContain(m.search_query_limit_error());
  expect(collapsed).not.toContain('aria-invalid="true"');
});

function renderConnected(node: ReactNode) {
  return renderToStaticMarkup(
    createElement(QueryClientProvider, { client: new QueryClient() }, createElement(RecentSearchBinding, null, node)),
  );
}

test('new text searches default to operators while route and prefilled queries keep their syntax', () => {
  const render = (props: Parameters<typeof HeaderSearch>[0]) => renderConnected(createElement(HeaderSearch, props));
  const advanced = 'name="syntax" value="advanced"';
  expect(render({ locale: 'en', draftKey: 'new', committed: false })).toContain(advanced);
  expect(render({ locale: 'en', draftKey: 'old', initialQuery: 'some (text)' })).not.toContain(advanced);
  expect(render({ locale: 'en', draftKey: 'preset', committed: false, initialQuery: 'some (text)' })).not.toContain(
    advanced,
  );
  expect(
    render({ locale: 'en', draftKey: 'old', initialQuery: 'some (text)', fields: [['syntax', 'advanced']] }),
  ).toContain(advanced);
});

test('independent HeaderSearch instances own unique forms and shortcut help', () => {
  const markup = renderConnected(
    createElement(
      'div',
      null,
      createElement(HeaderSearch, { locale: 'en', initialQuery: 'A visible draft', keyboardShortcut: true }),
      createElement(HeaderSearch, {
        locale: 'en',
        keyboardShortcut: true,
        presentation: 'icon',
        scope: { kind: 'Collection', id: 'reading', name: 'Reading list' },
      }),
    ),
  );
  const document = renderedDocument(markup);
  const ids = Array.from(document.querySelectorAll('[id]'), (node) => node.id);
  expect(new Set(ids).size).toBe(ids.length);
  const triggers = Array.from(document.querySelectorAll('button[aria-keyshortcuts]'));
  expect(triggers[0]!.textContent).toBe('A visible draft');
  expect(triggers[1]!.getAttribute('aria-label')).toBe(m.header_search_in_scope({ scope: 'Reading list' }));
  const helpIds = new Set<string>();
  const forms = new Set<Element>();
  for (const trigger of triggers) {
    const form = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    const input = form.querySelector('[role=combobox]')!;
    const help = trigger.getAttribute('aria-describedby')!;
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain(help);
    expect(document.getElementById(help)?.textContent).toBe(m.header_search_keyboard_help());
    forms.add(form);
    helpIds.add(help);
  }
  expect(forms.size).toBe(2);
  expect(helpIds.size).toBe(2);
});
