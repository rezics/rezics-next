import type { GameAtlas, GameAtlasApi } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { withDesktop } from './desktop-test';

test('a game can save a link offline, reopen it explicitly and cancel an edit without replacing it', () =>
  withDesktop(async ({ root, click, button, input, network, text }) => {
    const { GameAtlasPanel } = await import('./game-atlas');
    const href = 'https://rezics.com/en/atlases/02345678-abcd-4abc-9abc-0123456789ab?revision=3';
    const instance = { kind: 'local', id: 'local-one', name: 'Local' } as const;
    const saved: GameAtlas = { version: 'chosen', link: { href, revision: 3 } };
    const api = {
      readGameAtlas: async () => ({ version: null, link: null }),
      setGameAtlas: mock<GameAtlasApi['setGameAtlas']>(async () => saved),
      openGameAtlas: mock<GameAtlasApi['openGameAtlas']>(async () => {}),
      discoverGameAtlases: mock<GameAtlasApi['discoverGameAtlases']>(async () => {}),
    };
    await network(false);
    await act(async () => root.render(<GameAtlasPanel api={api} instance={instance} />));
    expect(button('Browse atlases')?.disabled).toBe(true);
    await input('atlas-link', href);
    await click('Save link');
    expect(api.setGameAtlas).toHaveBeenCalledWith(instance.id, null, href);
    expect(text()).toContain('Revision 3');
    expect(button('Open Atlas')?.disabled).toBe(true);
    await click('Edit link');
    await input('atlas-link', href + '9');
    await click('Cancel');
    expect(api.setGameAtlas).toHaveBeenCalledTimes(1);
    await network(true);
    expect(api.openGameAtlas).not.toHaveBeenCalled();
    await click('Open Atlas');
    expect(api.openGameAtlas).toHaveBeenCalledWith(instance.id, 'chosen');
    await click('Browse atlases');
    expect(api.discoverGameAtlases).toHaveBeenCalledWith(instance.id, null);
  }));
