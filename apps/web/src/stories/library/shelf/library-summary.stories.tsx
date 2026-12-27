import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PersonalLibraryPage } from '../../../library/shelf/entries-page';
import type { PersonalLibraryView } from '../../../library/shelf/entries-read';
import type { ShelfSummaryState } from '../../../library/shelf/shelf-summary-observation';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Library/Shelf/Summary',
  id: 'patterns-library-summary',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'reading_progress', 'collections'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const empty: PersonalLibraryView = { signedIn: true, entries: [], next: null };
const zero: ShelfSummaryState = {
  state: 'loaded',
  summary: {
    tabs: {
      all: { shown: 0, total: 0 },
      in_progress: { shown: 0, total: 0 },
      planned: { shown: 0, total: 0 },
      completed: { shown: 0, total: 0 },
      paused: { shown: 0, total: 0 },
      dropped: { shown: 0, total: 0 },
      collections: { shown: 0, total: 0 },
    },
  },
};
function render(summary: ShelfSummaryState, page = empty) {
  return (
    <PatternStory visitor="Signed In" path="/library">
      <AppShell>
        <PersonalLibraryPage
          page={page}
          locale={getLocale()}
          display={{ layout: 'grid', size: 'm' }}
          continueState={{ state: 'loaded', entries: [], next: null }}
          acceptedNavigation={{
            pins: { state: 'loaded', pins: [], revision: 1, next: null },
            collections: [],
            collectionsState: 'loaded',
          }}
          summary={{ page: summary, retry: () => {} }}
        />
      </AppShell>
    </PatternStory>
  );
}
export const ReadyZeroFirstUse: Story = {
  render: () => render(zero),
  play: async ({ canvasElement }) => {
    const canvas = within(await within(canvasElement).findByRole('main'));
    await expect(await canvas.findByRole('heading', { name: m.library_empty_title(), level: 3 })).toBeVisible();
    const browse = canvas.getByRole('link', { name: m.library_browse() });
    await expect(browse).toBeVisible();
    await expect(browse).toHaveAttribute('href', `/${getLocale()}/catalogue`);
    await expect(canvas.queryByRole('button', { name: m.library_view() })).toBeNull();
    await expect(canvas.queryByRole('group', { name: m.library_shelf_filters() })).toBeNull();
    await expect(canvasElement.querySelector('[data-header-search] input[name="q"]')).toBeInTheDocument();
  },
};
export const Preparing: Story = { render: () => render({ state: 'preparing' }) };
export const AcknowledgedChange: Story = { render: () => render({ state: 'stale' }) };
export const SummaryFailedRowsRetained: Story = {
  render: () =>
    render(
      { state: 'unavailable' },
      {
        signedIn: true,
        next: null,
        entries: [
          {
            subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
            state: 'planned',
            revision: 1,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
            subject: {
              id: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
              type: 'Book',
              types: ['Book'],
              label: 'Retained Entry',
              cover: null,
            },
            changeKey: 'summary-state',
            removeKey: 'summary-remove',
          },
        ],
      },
    ),
};
export const ProgressDeniedCountsRetained: Story = { render: () => render(zero, { ...empty, readState: 'denied' }) };
export const FilteredZero: Story = {
  render: () =>
    render(
      {
        state: 'loaded',
        summary: {
          tabs: {
            ...zero.summary.tabs,
            all: { shown: 0, total: 12 },
            planned: { shown: 0, total: 12 },
          },
        },
      },
      { ...empty, type: 'schema:Book', typeLabel: 'Book' },
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(await within(canvasElement).findByRole('main'));
    const trigger = await canvas.findByRole('button', {
      name: `${m.library_shelf_address_state()} ${m.library_state_all()}`,
    });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const options = await within(document.body).findByRole('navigation', { name: m.library_shelf_address_state() });
    await waitFor(() => expect(options).toBeVisible());
    await expect(within(options).getAllByRole('link')).toHaveLength(6);
    await expect(options.querySelector('a[aria-current="page"]')).toHaveTextContent(m.library_state_all());
    await expect(options.querySelector('a[href$="/library/collections"]')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
