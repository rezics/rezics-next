import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { NarrataMap, type NarrataMapEdge, type NarrataMapNode } from './narrata-map';

const meta = {
  title: 'Book/Reader/Interactive Map',
  component: NarrataMap,
  args: { label: 'Your route through Harbor Lights' },
  render: (args) => (
    <div className="mx-auto max-w-5xl p-2 sm:p-5">
      <NarrataMap {...args} />
    </div>
  ),
} satisfies Meta<typeof NarrataMap>;
export default meta;
type Story = StoryObj<typeof meta>;

const longTitle = 'À la salle des signaux, tout au bout de la jetée du port';
const routeNodes: readonly NarrataMapNode[] = [
  { id: 'quay', x: 0, y: 0, title: 'The quay', status: 'visited', href: '#the-quay' },
  { id: 'hold', x: 1, y: 0, title: 'The cargo hold', status: 'visited' },
  { id: 'signal', x: 2, y: 1, title: longTitle, status: 'visited' },
  { id: 'ending', x: 3, y: 0, title: 'A place aboard', status: 'ending' },
];
const routeEdges: readonly NarrataMapEdge[] = [
  { id: 'visit', source: 'quay', target: 'hold', label: 'Visit the cargo hold', taken: true },
  { id: 'follow-bell', source: 'hold', target: 'signal', label: 'Follow the bell', taken: true },
  { id: 'vouch', source: 'signal', target: 'ending', label: 'Ask the keeper to vouch for you', taken: true },
];

export const RevealedRoute: Story = {
  args: { nodes: routeNodes, edges: routeEdges },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const preview = () => canvasElement.querySelector('[data-slot="narrata-node-preview"]');
    const activeEdges = () => canvasElement.querySelectorAll('.narrata-map-edge-active');
    const signal = await canvas.findByRole('button', { name: `${longTitle} Visited` });
    await userEvent.hover(signal);
    await waitFor(() => expect(preview()).toHaveTextContent(longTitle));
    await expect(activeEdges()).toHaveLength(2);
    await userEvent.unhover(signal);
    await waitFor(() => expect(preview()).toBeNull());

    const fit = canvas.getByRole('button', { name: 'Fit map to view' });
    fit.focus();
    await userEvent.tab();
    const quay = canvas.getByRole('button', { name: 'The quay Visited' });
    await expect(quay).toHaveFocus();
    await waitFor(() => expect(preview()).toHaveTextContent('The quay'));
    await expect(activeEdges()).toHaveLength(1);
    await userEvent.keyboard('{Enter}');

    const body = within(canvasElement.ownerDocument.body);
    const details = within(await body.findByRole('dialog', { name: 'The quay' }));
    await waitFor(() => expect(details.getByText('Visit the cargo hold')).toBeVisible());
    await expect(details.getByText('Taken')).toBeVisible();
    await expect(details.getByRole('link', { name: 'Open chapter' })).toHaveAttribute('href', '#the-quay');
    const connections = details.getAllByRole('list')[1]!;
    await userEvent.click(within(connections).getByRole('button', { name: 'The cargo hold' }));
    const moved = within(await body.findByRole('dialog', { name: 'The cargo hold' }));
    await expect(moved.queryByRole('link', { name: 'Open chapter' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(quay).toHaveFocus());
  },
};
