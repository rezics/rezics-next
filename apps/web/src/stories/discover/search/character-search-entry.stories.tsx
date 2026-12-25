import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { prepareClosedCharacterSearch } from '../../../kernel/fake/character-search-closed';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Discover/Search/Character and People',
  id: 'pages-discover-character-search',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path="/search/characters?name=Genji"
      prepareFixture={prepareClosedCharacterSearch}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: m.character_person_heading() })).toBeVisible();
    const results = within(await canvas.findByRole('region', { name: m.character_person_results() }));
    await expect(await results.findByText(m.discovery_closed())).toBeVisible();
    await expect(results.queryByRole('listitem')).toBeNull();
    const edit = canvas.getByText('Genji', { selector: 'summary bdi' }).closest('summary')!;
    await expect(edit.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(edit);
    await expect(canvas.getByRole('searchbox', { name: m.character_person_name() })).toHaveValue('Genji');
    await userEvent.click(edit);
  },
};

export const People: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path="/search/characters?mode=people&name=Mira&language=ja&language=en&threshold=1"
    />
  ),
};
