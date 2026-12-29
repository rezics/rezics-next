import type {
  VisualNovelCatalogDesktopApi,
  VisualNovelCatalogPage,
  VisualNovelCatalogDetails,
} from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { withDesktop } from '../../renderer/desktop-test';

const instance = { id: 'game-1', kind: 'visual-novel' as const, name: 'Private library name', subjectId: 'keep-me' };
const manual = { title: 'Local title', originalTitle: '', developer: '', released: '', vndbId: '', developerIds: '' };
const match = {
  title: 'Blue Sky',
  originalTitle: '青空',
  developer: 'Snow',
  released: '2020',
  vndbId: 'v17',
  developerIds: 'p1',
};

function fixture() {
  return {
    readVisualNovelCatalog: mock(async () => ({ revision: 'before', details: manual })),
    saveVisualNovelCatalog: mock(async (_id: string, details: VisualNovelCatalogDetails | null, _revision: string) => ({
      revision: 'after',
      details,
    })),
    searchVisualNovelCatalog: mock(
      async (_query: string, _id: string, _page?: number): Promise<VisualNovelCatalogPage> => ({
        matches: [match],
        more: false,
      }),
    ),
    cancelVisualNovelCatalogSearch: mock(async (_id: string) => {}),
  } satisfies VisualNovelCatalogDesktopApi;
}

test('VNDB namesakes can be reviewed past the first page without copying them into the draft', () =>
  withDesktop(async ({ root, input, click, text }) => {
    const { VisualNovelCatalogPanel } = await import('./catalog');
    const api = fixture();
    api.searchVisualNovelCatalog.mockImplementation(async (_query, _id, page) =>
      page === 2 ? { matches: [{ ...match, vndbId: 'v19' }], more: false } : { matches: [match], more: true },
    );
    await act(async () => root.render(<VisualNovelCatalogPanel api={api} instance={instance} />));
    await input('catalogQuery', 'Sky');
    await click('Search VNDB');
    await click('Next page');
    await click('Review Blue Sky v19');
    await click('Back to matches');
    expect(text()).toContain('v19');
    await click('Previous page');
    expect(text()).toContain('v17');
    expect(api.searchVisualNovelCatalog.mock.calls.map(([query, , page]) => [query, page])).toEqual([
      ['Sky', 1],
      ['Sky', 2],
      ['Sky', 1],
    ]);
    expect(api.saveVisualNovelCatalog).not.toHaveBeenCalled();
  }));

test('the VNDB panel waits for explicit search, review, field selection and save', () =>
  withDesktop(async ({ root, window, input, click, button, text }) => {
    const { VisualNovelCatalogPanel } = await import('./catalog');
    const api = fixture();
    await act(async () => root.render(<VisualNovelCatalogPanel api={api} instance={instance} />));
    expect(button('Choose cover')).toBeDefined();
    expect(
      window.document.querySelector<InstanceType<typeof window.HTMLInputElement>>('input[name="catalogQuery"]')?.value,
    ).toBe('');
    await input('catalogQuery', 'Sky');
    expect(api.searchVisualNovelCatalog).not.toHaveBeenCalled();
    await click('Search VNDB');
    expect(api.searchVisualNovelCatalog).toHaveBeenCalledWith('Sky', expect.any(String), 1);
    await click('Review Blue Sky');
    expect(text()).toContain('Replaces “Local title”');
    await input('released', '2021');
    await click('Copy selected fields');
    expect(api.saveVisualNovelCatalog).not.toHaveBeenCalled();
    expect(
      window.document.querySelector<InstanceType<typeof window.HTMLInputElement>>('input[name="title"]')?.value,
    ).toBe('Local title');
    await input('developer', 'Manual studio');
    await click('Save catalog details');
    expect(api.saveVisualNovelCatalog).toHaveBeenCalledWith(
      instance.id,
      { ...match, title: 'Local title', developer: 'Manual studio', released: '2021' },
      'before',
    );
    expect(text()).toContain('saved on this device');
    expect(button('Clear catalog details')?.disabled).toBe(false);
  }));

test('losing the network cancels lookup, ignores a late result and preserves offline edits', () =>
  withDesktop(async ({ root, input, click, text, network, button }) => {
    const { VisualNovelCatalogPanel } = await import('./catalog');
    const api = fixture();
    const late = Promise.withResolvers<VisualNovelCatalogPage>();
    api.searchVisualNovelCatalog.mockImplementation(() => late.promise);
    await act(async () => root.render(<VisualNovelCatalogPanel api={api} instance={instance} />));
    await input('catalogQuery', 'Sky');
    await click('Search VNDB');
    await network(false);
    expect(api.cancelVisualNovelCatalogSearch).toHaveBeenCalledWith(api.searchVisualNovelCatalog.mock.calls[0]![1]);
    await act(async () => late.resolve({ matches: [match], more: false }));
    expect(text()).not.toContain('Blue Sky');
    expect(button('Search VNDB')).toBeUndefined();
    await input('title', 'Manual');
    await click('Save catalog details');
    expect(api.saveVisualNovelCatalog).toHaveBeenCalledWith(instance.id, { ...manual, title: 'Manual' }, 'before');
    await network(true);
    expect(api.searchVisualNovelCatalog).toHaveBeenCalledTimes(1);
  }));
