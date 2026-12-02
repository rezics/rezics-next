import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { setLibraryEntriesStoryMode } from '../../../kernel/fake/library-entries-story';
import { readingPageFixture } from '../../../kernel/fake/settings-preferences-reading';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Account/Preferences/Library View Defaults',
  id: 'pages-account-settings-shelf-defaults',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The Display settings route with synthetic Library types and a local layout draft.',
      },
    },
  },
  beforeEach: () => setLibraryEntriesStoryMode('recorded'),
  render: () => <PageStory visitor="Signed In" path="/settings?reading-state=default#display" />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const TypeLayoutDraft: Story = {
  name: 'Library type layout draft',
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const types = within(await main.findByRole('region', { name: m.settings_shelf_types_heading() }));
    const popup = within(canvasElement.ownerDocument.body);
    const save = main.getByRole('button', { name: m.settings_shelf_save() });
    const preferences = readingPageFixture()!;

    async function selectCurrentType() {
      const type = await types.findByRole('combobox', { name: m.settings_shelf_type() });
      await userEvent.click(type);
      const menu = within(await popup.findByRole('listbox'));
      const choices = menu.getAllByRole('option', { name: (name) => name !== m.settings_shelf_type_choose() });
      await expect(choices).toHaveLength(1);
      await userEvent.click(choices[0]!);
    }

    await expect(save).toBeDisabled();
    await userEvent.click(types.getByRole('button', { name: m.settings_shelf_types_load() }));
    await selectCurrentType();
    await expect(await types.findByText('schema:Book', { exact: true })).toBeVisible();
    await expect(types.getByText(m.settings_shelf_type_inherits({ layout: m.library_layout_grid() }))).toBeVisible();

    await userEvent.click(types.getByRole('button', { name: m.library_types_next() }));
    await expect(await types.findByRole('button', { name: m.library_collections_previous() })).toBeEnabled();
    await waitFor(() => expect(types.getByRole('heading', { name: m.settings_shelf_types_heading() })).toHaveFocus());
    await expect(types.queryByText('schema:Book', { exact: true })).not.toBeInTheDocument();
    await selectCurrentType();
    await expect(await types.findByText('schema:Movie', { exact: true })).toBeVisible();

    await userEvent.click(types.getByRole('combobox', { name: m.settings_shelf_type_layout() }));
    const layouts = within(await popup.findByRole('listbox'));
    await userEvent.click(layouts.getByRole('option', { name: m.library_layout_table() }));
    await expect(await types.findByText(m.settings_shelf_type_unsaved())).toBeVisible();
    await expect(types.getByText(m.settings_shelf_type_override({ layout: m.library_layout_table() }))).toBeVisible();
    await expect(save).toBeEnabled();
    await expect(preferences.calls).toHaveLength(0);
  },
};
