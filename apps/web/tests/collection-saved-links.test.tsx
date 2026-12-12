import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createContext } from 'react';
import * as start from '../.storybook/react-start';
import type { FavoriteEntry, FavoriteRead, FavoriteWrite } from '../src/favorites/contract';
import { installLayoutGlobals } from './support/dom-globals';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const preview = createContext<object | null>(null);
mock.module('../src/favorites/menu', () => ({ SavedPagesContext: preview }));
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/collections/alpha' });
const restoreGlobals = installLayoutGlobals(window, { HTMLButtonElement: window.HTMLButtonElement });
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createRoot } = await import('react-dom/client');
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
const { m } = await import('../src/paraglide/messages.js');
const readerOrigin = { subject: 'owner', csrfFingerprint: await privateReaderFingerprint('csrf') };
const reads: FavoriteRead[] = [];
const writes: FavoriteWrite[] = [];
const hidden: FavoriteEntry = {
  id: 'entry-id',
  note: 'Private text',
  createdAt: '2026-12-12T00:00:00Z',
  updatedAt: '2026-12-12T00:00:00Z',
  target: null,
};
const visible: FavoriteEntry = {
  ...hidden,
  id: 'entry-link',
  target: { resourceKind: 'collection', resourceId: 'linked', title: 'Books' },
};
mock.module('../src/favorites/transport', () => ({
  readFavorites: async ({ data }: { data: FavoriteRead }) => {
    reads.push(data);
    if (data.kind !== 'list') throw new Error('A saved link must not trigger a nested read');
    const entries = data.collectionId === 'empty' ? [] : data.cursor ? [hidden] : [visible];
    const collectionId = data.collectionId === 'wrong' ? 'unrelated' : data.collectionId;
    return { kind: 'list', readerOrigin, page: { collectionId, entries, nextCursor: data.cursor ? null : 'next' } };
  },
  writeFavorite: async ({ data }: { data: FavoriteWrite }) => {
    writes.push(data);
    return { kind: 'saved', readerOrigin };
  },
}));
const favorites = await import('../src/favorites/current');
const reader = { id: 4, subject: 'owner' };
spyOn(favorites, 'useFavoritesReader').mockReturnValue({
  ...reader,
  csrfToken: 'csrf',
  current: () => true,
  snapshot: { state: 'signed-in', observation: reader },
});
const admission = spyOn(favorites, 'useFavoriteAdmission').mockReturnValue('available');
const { CollectionSavedLinks } = await import('../src/favorites/collection-links');

afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreGlobals();
});

test('only the active destination gets direct links, cursor reads and removal of its own hidden row', async () => {
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  let current = true;
  const render = (collectionId: string, owner = 'owner', recording: object | null = null) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <preview.Provider value={recording}>
            <CollectionSavedLinks owner={owner} collectionId={collectionId} isCurrent={() => current} />
          </preview.Provider>
        </QueryClientProvider>,
      );
    });
  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
  const click = async (label: string) => {
    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent?.startsWith(label))!.click();
    });
    await settle();
  };
  try {
    await render('alpha', 'other');
    await render('alpha', 'owner', {});
    admission.mockReturnValue('denied');
    await render('alpha');
    expect(reads).toHaveLength(0);

    admission.mockReturnValue('available');
    for (const id of ['wrong', 'empty']) {
      await render(id);
      await settle();
      expect(host.querySelector('details')).toBeNull();
    }
    await render('alpha');
    await settle();
    expect(reads.at(-1)).toEqual({ subject: 'owner', kind: 'list', collectionId: 'alpha', sort: 'newest' });
    expect(host.querySelector('a')?.href).toContain('/collections/linked');
    expect(host.textContent).toContain(m.favorites_links_private());
    host.querySelector('details')!.open = true;
    await click(m.favorites_next());
    expect(reads.at(-1)).toMatchObject({ collectionId: 'alpha', cursor: 'next' });
    expect(host.querySelector('a')).toBeNull();
    expect(host.textContent).toContain(m.favorites_content_unavailable());
    expect(host.innerHTML).not.toContain(hidden.id);
    expect(host.textContent).not.toContain(hidden.note!);
    await click(m.favorites_remove());
    expect(writes).toHaveLength(0);
    await click(m.rw_personal_confirm());
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ subject: 'owner', kind: 'remove', id: hidden.id });
    current = false;
    await render('alpha');
    expect(host.textContent).toBe('');
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});
