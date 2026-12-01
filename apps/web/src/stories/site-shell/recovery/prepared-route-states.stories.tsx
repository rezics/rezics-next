import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/app-shell';
import { RouteLoading, type PendingLayout } from '../../../shell/pending';
import { RouteState } from '../../../shell/route-state';
import { PatternStory } from '../../page';
import { checkRouteWithoutRetry, exerciseRouteRetry, RouteErrorFixture } from './route-error-fixture';

const meta = {
  title: 'Site Shell/Errors and Recovery/Prepared Route States',
  id: 'pages-shell-route-recovery',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Prepared loading and long-copy fixtures mount the real shell and route-state components. Route Errors exercises the normal router with bounded offer responses.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Retry: Story = {
  name: 'Keyboard Retry',
  render: () => <RouteErrorFixture outcome="unavailable" />,
  tags: ['!dev', 'interaction'],
  play: (context) => exerciseRouteRetry(context, { keyboard: true }),
};

export const FailedRetry: Story = {
  render: () => <RouteErrorFixture outcome="still-unavailable" />,
  tags: ['!dev', 'interaction'],
  parameters: { docs: { description: { story: 'Historical URL. Review Still Unavailable under Route Errors.' } } },
  play: (context) => exerciseRouteRetry(context, { stillUnavailable: true }),
};

export const Closed: Story = {
  render: () => <RouteErrorFixture outcome="closed" />,
  tags: ['!dev'],
  parameters: { docs: { description: { story: 'Historical URL. Review Closed under Route Errors.' } } },
  play: (context) => checkRouteWithoutRetry(context, m.platform_closed_heading()),
};

export const Missing: Story = {
  render: () => <RouteErrorFixture outcome="missing" />,
  tags: ['!dev'],
  parameters: { docs: { description: { story: 'Historical URL. Review Not Found under Route Errors.' } } },
  play: (context) => checkRouteWithoutRetry(context, m.not_found_heading()),
};

function PreparedLoading({ layout, exerciseExit = false }: { layout: PendingLayout; exerciseExit?: boolean }) {
  const [left, setLeft] = useState(false);
  return (
    <PatternStory visitor="Signed Out">
      <AppShell>
        {left ? <RouteState kind="missing" /> : <RouteLoading layout={layout} />}
        {exerciseExit && !left && (
          <aside aria-label="Prepared fixture controls" className="mt-8 border-t border-border pt-4">
            <Button type="button" variant="outline" size="sm" onClick={() => setLeft(true)}>
              Leave prepared loading
            </Button>
          </aside>
        )}
      </AppShell>
    </PatternStory>
  );
}

async function pendingReady({ canvasElement }: { canvasElement: HTMLElement }) {
  const main = await within(canvasElement).findByRole('main');
  const busy = main.querySelector('[aria-busy="true"]');
  await expect(busy).toBeVisible();
  await expect(main.querySelectorAll('[data-skeleton-block]').length).toBeLessThanOrEqual(12);
  await expect(within(main).getAllByRole('heading', { level: 1 })).toHaveLength(1);
}

export const Feed: Story = { render: () => <PreparedLoading layout="feed" />, play: pendingReady };
export const Detail: Story = { render: () => <PreparedLoading layout="detail" />, play: pendingReady };
export const Form: Story = { render: () => <PreparedLoading layout="form" />, play: pendingReady };
export const Generic: Story = { render: () => <PreparedLoading layout="page" />, play: pendingReady };

export const LeaveLoading: Story = {
  render: () => <PreparedLoading layout="detail" exerciseExit />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pendingReady(context);
    const canvas = within(context.canvasElement);
    const main = canvas.getByRole('main');
    const control = within(main).getByRole('button', { name: 'Leave prepared loading' });
    control.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await within(main).findByRole('heading', { name: m.not_found_heading() })).toBeVisible();
    await expect(canvas.getByRole('main')).toBe(main);
    await expect(main.querySelector('[aria-busy="true"]')).toBeNull();
  },
};

function LongRecovery() {
  return (
    <PatternStory visitor="Signed Out">
      <AppShell>
        <RouteState
          heading={m.error_heading()}
          message={Array(4).fill(m.route_error_description()).join(' ')}
          recovery={m.route_retry_later()}
        />
      </AppShell>
    </PatternStory>
  );
}
export const LongStrings: Story = {
  name: 'Long Recovery Copy',
  globals: { locale: 'de' },
  render: () => <LongRecovery />,
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    await expect(within(main).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const home = within(main).getByRole('link', { name: m.status_home() });
    home.focus();
    await userEvent.tab();
    await expect(within(main).getByRole('link', { name: m.status_search() })).toHaveFocus();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
  },
};
