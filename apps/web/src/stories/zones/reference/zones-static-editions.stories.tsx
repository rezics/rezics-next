import { pickText } from '@rezics/composition';
import { getLocale } from '../../../paraglide/runtime.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  readStaticEdition,
  zoneEditionDirectoryPath,
  zoneEditionPath,
} from '../../../kernel/fake/zone-static-editions';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Zones/Reference/Static Reading Room',
  id: 'pages-community-zones-static-reading-room',
  tags: ['!dev'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Follow links across eight fictional Zones that use authored pages without live data sources.',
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
      if (path === zoneEditionDirectoryPath) {
        const page = canvasElement.querySelector<HTMLElement>('[data-zone-page]');
        if (!page) throw new Error('The static directory has no admitted page.');
        expect(within(page).getAllByRole('heading', { level: 2 })).toHaveLength(1);
        expect(canvas.queryByRole('navigation', { name: m.rwzonespot_on_this_page() })).toBeNull();
      }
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
