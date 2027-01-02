import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';
import { libraryFor } from './stories/library';

const meta = {
  title: 'Library/Game packs',
  component: LibraryApp,
  args: { development: false },
  beforeEach: withDesktop('returning', () => {
    const library = structuredClone(libraryFor('returning'));
    const instance = library.instances.find((i) => i.id === 'game-orchard')!;
    instance.name = 'Factorio';
    delete instance.installSource;
    return {
      readGameLibrary: async () => structuredClone(library),
      listInstances: async () => structuredClone(library.instances),
      async chooseGamePack(id, game, gameVersion) {
        if (id !== instance.id || game !== 'factorio' || gameVersion !== '2.0.16')
          throw new Error('Choose Factorio 2.0.16 for the example locale pack.');
        return {
          ticket: 'sample',
          id: 'sky-locale',
          targetId: '018943aa-abcd-4abc-9abc-0123456789ad',
          version: '1.0.1',
          title: 'Blue sky translations',
          source: 'order',
          requires: [],
          license: {
            name: 'Personal use',
            terms: 'Use this translation with your own copy of the game. Keep the credit when adapting it.',
            commercial: false,
            modify: true,
            redistribute: false,
            training: false,
            attribution: true,
            seats: 1,
          },
          pack: {
            game,
            gameVersion,
            title: 'Blue sky',
            version: '1.0.1',
            name: 'blue-sky_1.0.1.zip',
            sha256: 'a0'.repeat(32),
            size: 40180,
            payload: 8,
          },
        };
      },
      finishGamePack: async (ticket, confirm) => ticket === 'sample' && confirm,
    };
  }),
} satisfies Meta<typeof LibraryApp>;
export default meta;

export const LocalReceipt: StoryObj<typeof meta> = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Factorio'));
    await userEvent.click(await canvas.findByRole('tab', { name: 'Game packs' }));
    await userEvent.click(await canvas.findByRole('radio', { name: /Factorio/ }));
    await userEvent.type(canvas.getByRole('textbox', { name: 'Installed game version' }), '2.0.16');
    await userEvent.click(canvas.getByRole('button', { name: /Choose receipt/ }));
    await expect(await canvas.findByRole('button', { name: /Confirm destination/ })).toBeDisabled();
  },
};
