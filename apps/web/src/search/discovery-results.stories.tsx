import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { discoveryExample } from '../kernel/fake/search-discovery';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { DiscoveryResults } from './discovery-results';
import type { DiscoveryState } from './discovery';

const catalogueTitle = 'Mira’s Atlas';

const hits = structuredClone(discoveryExample.hits);
for (const { summary } of hits) {
  const image =
    summary.kind === 'account' ? summary.value.avatar : summary.kind === 'subject' ? summary.value.cover : null;
  if (image) {
    image.credit = {
      rightsHolder: 'Harbour Studio',
      via: { name: 'Illustration archive', url: 'https://example.org/illustrations' },
      license: 'CC-BY-4.0',
      obligations: ['cc:Attribution'],
    };
  }
}

const mixedAccountAndCatalogue: DiscoveryState = {
  status: 'ready',
  page: {
    ...discoveryExample,
    hits: hits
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
    await expect(canvas.getByRole('link', { name: 'Mira' })).toHaveAttribute('href', `/${getLocale()}/@mira`);
    await expect(canvas.getByRole('heading', { name: 'Mira Reading Room' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Mira Reading Room' })).toBeNull();
    await expect(canvas.getByRole('link', { name: catalogueTitle })).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent('Harbour Studio');
    await expect(canvas.queryByRole('link', { name: 'Illustration archive' })).toBeNull();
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
