import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { CopiesPage } from '../../../library/copies-page';
import type { CopyInventoryOptions } from '../../../library/copy-inventory-filters';
import { m } from '../../../paraglide/messages.js';
import { PatternStory, pagePaths } from '../../page';

const meta = {
  title: 'Library/Copies/Copies Filters',
  id: 'patterns-library-copies-filters',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const clothLabel = 'Édition reliée en toile avec illustrations et étui de protection';
const presentationOptions: CopyInventoryOptions = {
  kinds: {
    state: 'available',
    choices: [
      { id: 'print', label: 'Papier ancien', labelLanguage: 'fr', meaning: 'available' },
      { id: 'cloth', label: clothLabel, labelLanguage: 'fr', meaning: 'available' },
      { id: 'retired', label: 'retired', meaning: 'unsupported' },
      { id: 'unknown', label: 'unknown', meaning: 'unavailable' },
    ],
  },
  statuses: {
    state: 'available',
    choices: [{ id: 'shelf', label: 'On shelf', labelLanguage: 'en', meaning: 'available' }],
  },
};
function FilteredInventory({
  unavailable = false,
  missing = false,
  empty = false,
}: {
  unavailable?: boolean;
  missing?: boolean;
  empty?: boolean;
}) {
  const kind = empty ? null : missing ? 'lost-kind' : 'print';
  const status = empty ? null : 'shelf';
  const query = new URLSearchParams();
  if (kind) query.set('kind', kind);
  if (status) query.set('status', status);
  return (
    <PatternStory visitor="Signed In" path={`${pagePaths['library-copies']}${query.size ? `?${query}` : ''}`}>
      <div className="min-w-0 p-4">
        <CopiesPage
          page={{
            signedIn: true,
            subjectId: null,
            kind,
            status,
            copies: [],
            next: null,
            addKey: 'story-only',
            ...(unavailable ? { inventoryState: 'unavailable' } : {}),
            filterOptions: unavailable
              ? { kinds: { state: 'unavailable', choices: [] }, statuses: { state: 'unavailable', choices: [] } }
              : empty
                ? { kinds: { state: 'available', choices: [] }, statuses: { state: 'available', choices: [] } }
                : presentationOptions,
          }}
        />
      </div>
    </PatternStory>
  );
}
export const HistoricalChoices: Story = {
  render: () => <FilteredInventory />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.library_shelf_filters()));
    const kind = await canvas.findByRole('combobox', { name: m.library_copy_kind() });
    const form = canvas.getByRole<HTMLFormElement>('form', { name: m.library_copy_filters_active() });
    expect(kind).toHaveTextContent(`Papier ancien — ${m.library_copy_filter_available()}`);
    expect(kind).toHaveAccessibleDescription(m.library_copy_filter_history());
    await userEvent.click(kind);
    const choices = within(canvasElement.ownerDocument.body);
    expect(
      await choices.findByRole('option', { name: `retired — ${m.library_copy_filter_unsupported()}` }),
    ).toBeVisible();
    expect(choices.getByRole('option', { name: `unknown — ${m.library_copy_filter_unavailable()}` })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(kind).toHaveFocus();
      expect(kind).toHaveAttribute('aria-expanded', 'false');
    });
    expect(Object.fromEntries(new FormData(form))).toEqual({ kind: 'print', status: 'shelf' });

    await userEvent.keyboard('{Enter}');
    const cloth = await choices.findByRole('option', { name: `${clothLabel} — ${m.library_copy_filter_available()}` });
    expect(cloth).toBeVisible();
    expect(cloth.scrollWidth).toBeLessThanOrEqual(cloth.clientWidth);
    await userEvent.click(cloth);
    const selected = within(kind).getByText(`${clothLabel} — ${m.library_copy_filter_available()}`);
    expect(selected).toBeVisible();
    expect(selected.scrollWidth).toBeLessThanOrEqual(selected.clientWidth);
    expect(selected.scrollHeight).toBeLessThanOrEqual(selected.clientHeight);
    expect(Object.fromEntries(new FormData(form))).toEqual({ kind: 'cloth', status: 'shelf' });
    expect(canvas.getByText(m.library_copy_matching_empty())).toBeVisible();
  },
};
export const SelectedLabelMissing: Story = {
  render: () => <FilteredInventory missing />,
  async play({ canvasElement }) {
    await userEvent.click(await within(canvasElement).findByText(m.library_shelf_filters()));
    const kind = await within(canvasElement).findByRole('combobox', { name: m.library_copy_kind() });
    expect(kind).toHaveTextContent(`lost-kind — ${m.library_copy_filter_unavailable()}`);
  },
};
export const FilterOptionsUnavailable: Story = {
  render: () => <FilteredInventory unavailable />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole('combobox', { name: m.library_copy_status() });
    expect(canvas.getAllByText(m.library_copy_filter_options_unavailable())).toHaveLength(2);
    expect(status).toHaveTextContent(`shelf — ${m.library_copy_filter_unavailable()}`);
    expect(canvas.getByText(m.library_copy_inventory_unavailable())).toBeVisible();
    expect(canvas.queryByText(m.library_copy_matching_empty())).toBeNull();
  },
};
export const EmptyInventory: Story = {
  render: () => <FilteredInventory empty />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const filters = await canvas.findByText(m.library_shelf_filters());
    expect(filters.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(filters);
    expect(canvas.getAllByText(m.library_copy_filter_none())).toHaveLength(2);
    expect(canvas.getByRole('combobox', { name: m.library_copy_location() })).toBeVisible();
    expect(canvas.getByText(m.library_copy_empty())).toBeVisible();
  },
};
