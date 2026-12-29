import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { typedShelves, type SourcePage } from '../../../shared/library-cloud';
import { withDesktop } from '../../desktop-test';
import type { GameShelfProps } from './index';
import { matchGames } from './matches';

const subjectId = '018943aa-abcd-7abc-9abc-0123456789ab';
const steam = { id: 'steam', kind: 'local', subjectId, name: 'Harbor', installSource: { platform: 'steam' } } as const;
const disc = { id: 'disc', kind: 'local', subjectId: subjectId.toUpperCase(), name: 'Offline copy' } as const;
const unrelated = { id: 'other', kind: 'local', name: 'Harbor', installSource: { platform: 'steam' } } as const;

test('same titles and installation platforms never move unlinked games into an online source', () => {
  const entries = [{ subjectId, title: null }];
  const instances = [steam, disc, unrelated];
  const steamOnly = matchGames(entries, instances, 'steam', '');
  expect(steamOnly.online[0]?.copies).toEqual([steam]);
  expect(steamOnly.local).toEqual([unrelated]);
  const exact = matchGames(entries, instances, 'all', 'disc');
  expect(exact.online[0]?.copies).toEqual([disc]);
  expect(exact.local).toEqual([]);
  const relinked = matchGames(entries, [unrelated], 'all', '');
  expect(relinked.online[0]?.copies).toEqual([]);
  expect(relinked.local).toEqual([unrelated]);
});

test('switching accounts while paging retires the previous private results and review, including late responses', () =>
  withDesktop(async ({ root, click, input, text, window }) => {
    const { GameShelf } = await import('./index');
    const late = Promise.withResolvers<SourcePage>();
    const close = mock((_account: string, _request: unknown) => {});
    const first: SourcePage = {
      choice: typedShelves[0]!,
      entries: [{ subjectId, title: 'Private game' }],
      metadataUnavailable: false,
      next: 'next',
    };
    const api: GameShelfProps['api'] = {
      async searchInstallGames() {
        throw new Error('Unexpected public search');
      },
      async runCloudCommand(account, command, args) {
        switch (command) {
          case 'openLibrarySources':
          case 'selectLibrarySources':
            return { handle: account, saved: null, selected: [first.choice] };
          case 'readLibrarySource':
            if (args[2]) return late.promise;
            return account === 'first' ? first : { ...first, entries: [], next: null };
          case 'closeLibrarySources':
            return close(account, args[0]);
          default:
            throw new Error('Unexpected command');
        }
      },
    };
    const render = (accountId: string | null) =>
      act(async () =>
        root.render(
          <GameShelf
            api={api}
            accountId={accountId}
            resources={{
              save: async () => {
                throw new Error('Unexpected save');
              },
            }}
            instances={[unrelated]}
            openGame={() => {}}
            openResource={() => {}}
            reloadInstances={() => {}}
          />,
        ),
      );
    await render('first');
    await input('gameFilter', 'Private');
    expect(text()).toContain('Private game');
    await click('Next page');
    await render('second');
    expect(close).toHaveBeenCalledWith('first', expect.any(String));
    await act(async () => late.resolve(first));
    expect(text()).not.toContain('Private game');
    expect(text()).toContain('Harbor');
    expect(window.document.querySelector('input')?.value).toBe('');
    await render(null);
    expect(close).toHaveBeenCalledWith('second', expect.any(String));
    expect(text()).not.toContain('Games I own');
    expect(window.localStorage.length).toBe(0);
  }));
