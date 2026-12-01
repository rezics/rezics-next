import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { discoveryExample } from '../kernel/fake/search-discovery';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { DiscoveryResults } from './discovery-results';
import type { DiscoveryState } from './discovery';

const catalogueTitle = 'Mira’s Atlas';

const mixedAccountAndCatalogue: DiscoveryState = {
  status: 'ready',
  page: {
    ...discoveryExample,
    hits: discoveryExample.hits
      .filter((hit) => hit.summary.kind === 'account' || hit.key.kind === 'schema:Book')
      .map((hit) =>
        hit.key.kind === 'schema:Book'
          ? {
              ...hit,
              matchEvidence: {
                state: 'current',
                source: { id: hit.key.id, revision: 1 },
                query: '0'.repeat(64),
                reasons: [{ field: 'title', language: 'en', text: catalogueTitle, spans: [{ start: 0, end: 4 }] }],
              },
            }
          : hit,
      ),
  },
};

function Example({ state }: { state: DiscoveryState }) {
  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <DiscoveryResults state={state} locale={getLocale()} />
    </div>
  );
}

const meta = {
  title: 'Discover/Search/Content Results',
  id: 'patterns-discovery-shared-content-items',
  component: Example,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Search page uses this list to group each admitted hit and its matching evidence. The fixture contains a linked account, a handleless account and a catalogue work.',
      },
    },
  },
  args: { state: mixedAccountAndCatalogue },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MixedAccountAndCatalogue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);

    const account = canvasElement.querySelector<HTMLElement>(
      `[data-discovery-account="${discoveryExample.hits[1]!.key.id}"]`,
    )!;
    const title = within(account).getByRole('heading', { name: 'Mira', level: 2 });
    const accountLink = within(account).getByRole('link', { name: 'Mira' });
    await expect(title).toBeVisible();
    await expect(accountLink).toHaveAttribute('href', `/${getLocale()}/@mira`);

    const verifiedLink = within(account).getByRole('link', { name: m.discovery_verified_as({ name: 'Mira' }) });
    await expect(verifiedLink.closest('[data-content-item-slot="metadata"]')).not.toBeNull();
    await expect(getComputedStyle(verifiedLink).zIndex).toBe('20');
    const handleless = canvasElement.querySelector<HTMLElement>(
      `[data-discovery-account="${discoveryExample.hits[2]!.key.id}"]`,
    )!;
    await expect(within(handleless).getByRole('heading', { name: 'Mira Reading Room', level: 2 })).toBeVisible();
    await expect(within(handleless).queryByRole('link')).toBeNull();
    const subjectLink = canvas.getByRole('link', { name: catalogueTitle });
    await expect(subjectLink).toBeVisible();
    const subjectRow = subjectLink.closest('li')!;
    await expect(subjectRow.querySelector('[data-slot="search-match-primary"] mark')).toHaveTextContent('Mira');
    await expect(subjectRow.querySelectorAll('li')).toHaveLength(0);
  },
};

export const IndependentAccountLinks: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const accountLink = await canvas.findByRole('link', { name: 'Mira' });
    const verifiedLink = canvas.getByRole('link', { name: m.discovery_verified_as({ name: 'Mira' }) });
    accountLink.focus();
    await userEvent.tab();
    await expect(verifiedLink).toHaveFocus();
  },
};
