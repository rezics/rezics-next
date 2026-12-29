import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { CloudProps } from '../../cloud-props';
import type { SourceChoice, SourcePage, SourceReview } from '../../../shared/library-cloud';
import { withDesktop } from '../../desktop-test';

const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';
const id = '018943aa-abcd-4abc-9abc-0123456789ac';
const choice: SourceChoice = { source: { kind: 'collection', id }, title: 'Private games', membership: 'curated' };
const review: SourceReview = {
  handle: 'current',
  selected: [choice],
  saved: { revision: 3, writable: true, ids: [id] },
};
const page: SourcePage = {
  choice,
  next: 'continuation',
  metadataUnavailable: false,
  entries: [
    { subjectId, title: '<b>Adventure</b>' },
    { subjectId: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'No match' },
  ],
};

test('matching keeps local copies distinct, follows live links and preserves pagination through an empty filter', () =>
  withDesktop(async ({ root, button, click, text, window }) => {
    const { CloudPanel } = await import('./library-cloud');
    const read = mock(async (_handle: string, _id: string, _next?: string) => page);
    const api = {
      openLibrarySources: mock(async () => review),
      readLibrarySource: read,
      closeLibrarySources: mock(async () => {}),
    } as unknown as CloudProps['api'];
    const openGame = mock((_id: string) => {});
    const render = async (instances: CloudProps['instances']) =>
      act(async () =>
        root.render(
          <CloudPanel
            api={api}
            accountId="account"
            instance={undefined}
            instances={instances}
            openGame={openGame}
            refresh={() => {}}
          />,
        ),
      );
    await render([
      { id: 'one', name: 'Edition A', kind: 'local', subjectId },
      { id: 'two', name: 'Edition B', kind: 'visual-novel', subjectId: subjectId.toUpperCase() },
      { id: 'three', name: 'Unlinked', kind: 'local' },
    ]);
    expect(api.openLibrarySources).not.toHaveBeenCalled();
    await click('Load saved sources');
    expect(read).not.toHaveBeenCalled();
    await click('Read Private games');
    expect(text()).toContain('<b>Adventure</b>');
    expect(window.document.querySelector('b')).toBeNull();
    expect(button('Open Edition A')).toBeDefined();
    expect(button('Open Unlinked')).toBeUndefined();
    await click('Open Edition B');
    expect(openGame).toHaveBeenCalledWith('two');
    await click('Installed only');
    expect(text()).not.toContain('No match');
    await render([{ id: 'one', name: 'Edition A', kind: 'local', subjectId: id }]);
    expect(text()).toContain('No linked installations on this page');
    expect(button('Open Edition A')).toBeUndefined();
    await click('Next page');
    expect(read).toHaveBeenLastCalledWith('current', id, 'continuation');
    expect(text()).not.toContain('No match');
    read.mockResolvedValueOnce({
      choice: { source: choice.source, title: id, problem: 'revoked' },
      entries: [],
      next: null,
      metadataUnavailable: false,
    });
    await click('Installed only');
    await click('First page');
    expect(text()).toContain('revoked');
    expect(text()).not.toContain('Adventure');
    expect(text()).not.toContain('Private games');
    expect(window.localStorage.length).toBe(0);
  }));

test('ordering is explicit and saving a reviewed change once directs an interrupted upload to the queue', () =>
  withDesktop(async ({ root, button, click, text }) => {
    const { CloudPanel } = await import('./library-cloud');
    const shelf: SourceChoice = { source: { kind: 'shelf', id: 'video-games' }, title: 'Video games' };
    const select = mock(async (_handle: string, ids: string[]) => ({
      ...review,
      handle: ids.join(','),
      selected: ids.map((item) => (item === id ? choice : shelf)),
    }));
    const save = mock(async () => 'queued' as const);
    const api = {
      openLibrarySources: async () => review,
      selectLibrarySources: select,
      saveLibrarySources: save,
      closeLibrarySources: async () => {},
    } as unknown as CloudProps['api'];
    await act(async () =>
      root.render(
        <CloudPanel
          api={api}
          accountId="account"
          instance={undefined}
          instances={[]}
          openGame={() => {}}
          refresh={() => {}}
        />,
      ),
    );
    await click('Load saved sources');
    expect(button('Save selection')?.disabled).toBe(true);
    await click('Add Video games');
    await click('Move Video games up');
    expect(select).toHaveBeenLastCalledWith(id + ',video-games', ['video-games', id]);
    expect(save).not.toHaveBeenCalled();
    await click('Save selection');
    expect(save).toHaveBeenCalledWith('video-games,' + id);
    expect(text()).toContain('sync queue');
    expect(button('Save selection')).toBeUndefined();
  }));

test('owned games include uninstalled titles, narrow locally and disappear on account switch', () =>
  withDesktop(async ({ root, click, input, text, button, window }) => {
    const { CloudPanel } = await import('./library-cloud');
    const api = {
      openLibrarySources: async () => ({ ...review, selected: [], saved: null }),
      closeLibrarySources: mock(async () => {}),
      searchLibraryPlatforms: mock(async () => ({ matches: [{ id, title: 'Steam' }], next: null })),
      readOwnedGames: mock(async () => ({ status: 'ready', page })),
    } as unknown as CloudProps['api'];
    const render = (accountId: string) =>
      act(async () =>
        root.render(
          <CloudPanel
            api={api}
            accountId={accountId}
            instance={undefined}
            instances={[
              { id: 'one', name: 'Offline', subjectId, kind: 'local', installSource: { platform: 'standalone' } },
              { id: 'two', name: 'Steam only', kind: 'local', installSource: { platform: 'steam' } },
            ]}
            openGame={() => {}}
            refresh={() => {}}
          />,
        ),
      );
    await render('first');
    await click('Browse without saving');
    await input('platform', 'Steam');
    await click('Find platform');
    expect(api.readOwnedGames).not.toHaveBeenCalled();
    await click('Owned on Steam');
    expect(text()).toContain('No match');
    expect(button('Open Offline')).toBeDefined();
    expect(button('Open Steam only')).toBeUndefined();
    await click('Installed only');
    expect(text()).not.toContain('No match');
    expect(button('Open Offline')).toBeDefined();
    expect(api.readOwnedGames).toHaveBeenCalledTimes(1);
    await render('second');
    expect(text()).not.toContain('Adventure');
    expect(text()).not.toContain('Steam');
    expect(window.localStorage.length).toBe(0);
  }));

test('linked shelves distinguish two custom sources with the same local label without matching the game ID', async () => {
  const { matchesInstallation } = await import('../../installation-filter');
  const game = { id: 'one', kind: 'local', name: 'Offline', subjectId } as const;
  const source = { platform: 'custom', platformId: id, title: 'Harbour' } as const;
  const local = { ...game, installSource: source };
  expect(matchesInstallation(local, 'installed')).toBe(true);
  expect(matchesInstallation(local, `platform:${id}`)).toBe(true);
  expect(matchesInstallation(local, `platform:${subjectId}`)).toBe(false);
  const other = { ...game, installSource: { ...source, platformId: subjectId } };
  expect(matchesInstallation(other, `platform:${id}`)).toBe(false);
});
