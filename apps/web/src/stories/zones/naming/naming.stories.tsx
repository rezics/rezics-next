import type { Meta, StoryObj } from '@storybook/react-vite';
import { staticZoneHomeFake, staticZoneGuideFake } from '../../../kernel/fixtures/static-zones';
import { settingsStory } from '../settings/routed-settings';

const meta = {
  title: 'Zones/Naming/Authored Names',
  id: 'patterns-zones-authored-names',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Rename a Japanese bookshelf with a German translation. Save and open the reader to see which name accompanies the reading group’s book and guide. Changes last for this visit.',
      },
    },
  },
} satisfies Meta;
export default meta;

const bookshelf = {
  ...staticZoneHomeFake.zone,
  primaryLanguage: 'ja',
  labels: { ja: '私の本棚', de: 'Mein Regal' },
} as const;

export const CreateReadRenameRead: StoryObj = {
  name: 'Rename a multilingual bookshelf and visit its pages',
  ...settingsStory({
    id: bookshelf.id,
    recordedPage: (route) => {
      if (route === '') return { ...staticZoneHomeFake, zone: bookshelf };
      if (route === 'guide') return { ...staticZoneGuideFake, zone: bookshelf, reads: {} };
      return undefined;
    },
  }),
};
