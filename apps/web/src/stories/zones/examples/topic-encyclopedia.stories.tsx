import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { courierId, encyclopediaZoneId, pilot } from '../../../kernel/fixtures/zone-catalogue';
import { dualStoreGame, seriesBooks, seriesCharacters, seriesComic } from '../../../kernel/fixtures/zone-examples';
import { PageStory } from '../../page';

const path = '/zones/' + encyclopediaZoneId;
const meta = {
  title: 'Zones/Examples/Night Mail fan encyclopedia',
  id: 'zones-examples-topic-encyclopedia',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A subject encyclopedia spanning fiction, manga and games. Read an editorial essay, compare motifs, then follow shared Subject identities into their home works.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={path} previewNewTabs />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  name: 'Explore Night Mail',
};

export const CharacterIndex: Story = {
  name: 'From a character to a shared motif and a game',
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: 'Characters by role' }));
    const mio = await view.findByRole('link', { name: /Mio Asanagi/ });
    expect(mio.getAttribute('href')).toContain(path + '/subjects/' + seriesCharacters[0]!.id);
    expect(view.getByRole('link', { name: /Sora Nagi/ }).getAttribute('href')).toContain(pilot.id);
    await userEvent.click(mio);
    await view.findByRole('heading', { name: 'Mio Asanagi', level: 1 });
    const related = () => within(view.getByRole('region', { name: 'Related entries' }));
    const term = related().getByRole('link', { name: 'Messenger' });
    expect(term).toHaveAttribute('href', '/en/subjects/' + courierId);
    await userEvent.click(term);
    await view.findByRole('heading', { name: 'Messenger', level: 1 });
    const game = related().getByRole('link', { name: dualStoreGame.labels.en });
    expect(game).toHaveAttribute('href', '/en/subjects/' + dualStoreGame.id);
    await userEvent.click(game);
    await view.findByRole('heading', { name: dualStoreGame.labels.en, level: 1 });
  },
};

export const AcrossMedia: Story = {
  name: 'Compare the series and companion manga in an editorial article',
  globals: { locale: 'zh-Hant' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: '為什麼是車站？' }));
    await view.findByRole('heading', { level: 1, name: '為什麼是車站？' });
    for (const item of [seriesBooks[2]!, seriesComic]) {
      const link = view.getByRole('link', { name: new RegExp(item.labels['zh-Hant']) });
      expect(link.getAttribute('href')).toContain(path + '/subjects/' + item.id);
    }
    expect(view.queryByText(dualStoreGame.labels['zh-Hant'])).toBeNull();
  },
};
