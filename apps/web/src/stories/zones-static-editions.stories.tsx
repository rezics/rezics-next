import { pickText } from '@rezics/composition';
import { getLocale } from '../paraglide/runtime.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { readStaticEdition, zoneEditionDirectoryPath, zoneEditionPath } from '../kernel/fake/zone-static-editions';
import { PageStory, pageReady } from './page';

const meta = {
  title: 'Community/Zones/Static Reading Room',
  id: 'pages-community-zones-static-reading-room',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Eight authored, source-free Zone examples on the ordinary routed reader. The review directory and each field note are fictional configurations, not production sites or a dynamic catalogue.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function story(path: string): Story {
  return {
    render: () => <PageStory visitor="Signed Out" path={path} />,
    play: async ({ canvasElement }) => {
      await pageReady({ canvasElement });
      const canvas = within(canvasElement);
      const known = readStaticEdition(path.split('/').at(-1)!, '');
      if (!known) throw new Error('The selected Zone has no review fixture.');
      const locale = getLocale();
      const name = pickText(known.zone.labels, locale, 'en').text;
      expect(await canvas.findByRole('heading', { level: 1, name })).toBeVisible();
      expect(await canvas.findByText(/^(Specimen|觀察標本|观察样本)$/)).toBeVisible();
    },
  };
}

export const Directory: Story = story(zoneEditionDirectoryPath);
export const Book: Story = story(zoneEditionPath('book'));
export const Series: Story = story(zoneEditionPath('series'));
export const VisualNovel: Story = story(zoneEditionPath('visualNovel'));
export const Game: Story = story(zoneEditionPath('game'));
export const Anime: Story = story(zoneEditionPath('anime'));
export const Manga: Story = story(zoneEditionPath('manga'));
export const Character: Story = story(zoneEditionPath('character'));
export const Recipe: Story = story(zoneEditionPath('recipe'));
