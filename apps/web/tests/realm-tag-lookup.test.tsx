import type { RealmThreadTagPage } from '@rezics/client';
import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { installCatalogueCreationDom } from './support/catalogue-creation-dom';

const { contributor } = installCatalogueCreationDom();
const { createRoot } = await import('react-dom/client');
const { within } = await import('@testing-library/dom');
const { TagDirectory } = await import('../src/community/realm-community/tag-directory');
const { m } = await import('../src/paraglide/messages.js');

const path = '/en/realms/by-address/readers';
const local = '0192f3a0-6c1e-7b2a-9d4e-000000000051';
const translation = '0192f3a0-6c1e-7b2a-9d4e-000000000052';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000053';
const address = { tagCursor: 'more_tags' };
const page: RealmThreadTagPage = {
  realmId: '0192f3a0-6c1e-7b2a-9d4e-000000000050',
  tags: [{ id: local, name: 'Travel', minimumTopicCount: 2 }],
  nextTagCursor: null,
  selection: null,
};
const concept = { id: translation, type: 'skos:Concept', labels: { en: 'Translation' }, summary: null };
const suggestions = (...subjects: unknown[]) =>
  Response.json({ as_of: '2026-12-12T00:00:00.000Z', types: {}, subjects });

function directory() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const view = within(host);
  const { click, type, clear, user } = contributor();
  const field = (): HTMLInputElement => view.getByRole('searchbox', { name: m.realm_tags_filter_names() });
  const more = (): HTMLButtonElement => view.getByRole('button', { name: m.rwtagfind_more() });
  const show = (windowPage = page, current = () => true) =>
    act(async () =>
      root.render(<TagDirectory page={windowPage} path={path} address={address} locale="en" current={current} />),
    );
  async function close() {
    await act(async () => root.unmount());
    host.remove();
  }
  return { view, field, more, show, close, click, type, clear, user };
}

test('a one-tag directory filters locally and looks beyond this page only on explicit submission', async () => {
  const ui = directory();
  const transport = spyOn(globalThis, 'fetch').mockImplementation(async () =>
    suggestions(
      { ...concept, id: local, labels: { en: 'Travel' } },
      { ...concept, id: other, type: 'skos:ConceptScheme', labels: { en: 'Translation scheme' } },
      { ...concept, id: translation.toUpperCase() },
    ),
  );
  try {
    await ui.show();
    expect(ui.view.queryByRole('button', { name: m.rwtagfind_more() })).toBeNull();
    await ui.type(ui.field(), '  TRＡ  ');
    expect(ui.view.getByRole('link', { name: 'Travel' }).getAttribute('href')).toBe(
      `${path}?view=tags&tag=${local}&tagCursor=more_tags`,
    );
    expect(transport).not.toHaveBeenCalled();
    await act(async () => ui.user.keyboard('{Enter}'));
    expect(transport).not.toHaveBeenCalled();
    await ui.click(ui.more());
    const link = await ui.view.findByRole('link', { name: 'Translation' });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0]?.[0]).toBe('/api/search/suggestions?q=TR%EF%BC%A1&locale=en');
    expect(link.getAttribute('href')).toBe(`${path}?view=tags&tag=${translation}&tagCursor=more_tags`);
    expect(link.dataset.discoveryFocus).toBe('results');
    expect(link.dataset.historyReturnKey).toBe(`tag-${translation}`);
    expect(document.getElementById(link.getAttribute('aria-describedby') ?? '')?.textContent).toBe(m.rwtagfind_scope());
    expect(ui.view.getAllByRole('link', { name: 'Travel' })).toHaveLength(1);
    expect(ui.view.queryByText('Translation scheme')).toBeNull();
    await ui.clear(ui.field());
    await ui.type(ui.field(), 'Translation');
    expect(ui.view.queryByRole('link', { name: 'Travel' })).toBeNull();
    expect(ui.view.queryByRole('link', { name: 'Translation' })).toBeNull();
    expect(ui.view.getByText(m.rwtagfind_local())).toBeTruthy();
    expect(transport).toHaveBeenCalledTimes(1);
  } finally {
    transport.mockRestore();
    await ui.close();
  }
});

test('an empty directory keeps the query through a malformed response, an empty Concept subset and retry', async () => {
  const ui = directory();
  const transport = spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unexpected lookup'))
    .mockResolvedValueOnce(suggestions(concept, concept))
    .mockResolvedValueOnce(suggestions({ ...concept, type: 'schema:Book' }))
    .mockResolvedValueOnce(suggestions(concept));
  try {
    await ui.show({ ...page, tags: [] });
    await ui.type(ui.field(), '   ');
    expect(ui.view.queryByRole('button', { name: m.rwtagfind_more() })).toBeNull();
    await ui.type(ui.field(), 'a'.repeat(65));
    expect(ui.view.queryByRole('button', { name: m.rwtagfind_more() })).toBeNull();
    expect(ui.view.getByText(m.rwtagfind_limit())).toBeTruthy();
    await ui.clear(ui.field());
    await ui.type(ui.field(), '譯');
    expect(transport).not.toHaveBeenCalled();
    await ui.click(ui.more());
    expect(await ui.view.findByText(m.condition_concept_search_unavailable())).toBeTruthy();
    expect(ui.field().value).toBe('譯');
    expect(ui.view.queryByRole('link', { name: 'Translation' })).toBeNull();
    await ui.click(ui.more());
    expect(await ui.view.findByText(m.rwtagfind_empty())).toBeTruthy();
    expect(ui.view.queryByText(m.condition_concept_search_unavailable())).toBeNull();
    await ui.click(ui.more());
    expect(await ui.view.findByRole('link', { name: 'Translation' })).toBeTruthy();
    await ui.show({ ...page, tags: [] });
    expect(ui.view.queryByRole('link', { name: 'Translation' })).toBeNull();
    expect(transport).toHaveBeenCalledTimes(3);
  } finally {
    transport.mockRestore();
    await ui.close();
  }
});

test('editing, replacing the Realm or losing the reader retires pending and late suggestions', async () => {
  const ui = directory();
  const edited = Promise.withResolvers<Response>();
  const replaced = Promise.withResolvers<Response>();
  const revoked = Promise.withResolvers<Response>();
  const transport = spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unexpected lookup'))
    .mockReturnValueOnce(edited.promise)
    .mockReturnValueOnce(replaced.promise)
    .mockReturnValueOnce(revoked.promise);
  try {
    await ui.show();
    await ui.type(ui.field(), 'Tra');
    await ui.click(ui.more());
    expect(ui.view.getByText(m.header_search_loading())).toBeTruthy();
    await ui.type(ui.field(), 'n');
    expect(transport.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    await ui.click(ui.more());
    await act(async () => edited.resolve(suggestions(concept)));
    expect(ui.view.queryByRole('link', { name: 'Translation' })).toBeNull();
    expect(ui.view.getByText(m.header_search_loading())).toBeTruthy();

    let admitted = true;
    const replacement = { ...page, realmId: other };
    await ui.show(replacement, () => admitted);
    expect(transport.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
    expect(ui.field().value).toBe('');
    await act(async () => replaced.resolve(suggestions(concept)));
    expect(ui.view.queryByRole('link', { name: 'Translation' })).toBeNull();
    await ui.type(ui.field(), 'Tran');
    await ui.click(ui.more());
    admitted = false;
    await act(async () => revoked.resolve(suggestions(concept)));
    expect(ui.view.queryByRole('link', { name: 'Translation' })).toBeNull();
    expect(ui.view.queryByText(m.header_search_loading())).toBeNull();
    expect(transport).toHaveBeenCalledTimes(3);
  } finally {
    transport.mockRestore();
    await ui.close();
  }
});
