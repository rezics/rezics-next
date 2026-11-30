import type { Meta, StoryObj } from '@storybook/react-vite';
import { m } from '../../../paraglide/messages.js';
import {
  checkRouteWithoutRetry,
  checkUnavailableRoute,
  exerciseRouteRetry,
  RouteErrorFixture,
} from './route-error-fixture';

const meta = {
  title: 'Site Shell/Errors and Recovery/Route Errors',
  id: 'pages-shell-errors',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The ordinary offer route and the shared Web shell render these errors from bounded offer responses.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unavailable: Story = {
  render: () => <RouteErrorFixture outcome="unavailable" />,
  play: async (context) => {
    await checkUnavailableRoute(context);
  },
};

export const SuccessfulRetry: Story = {
  render: () => <RouteErrorFixture outcome="unavailable" />,
  tags: ['!dev', 'interaction'],
  play: (context) => exerciseRouteRetry(context),
};

export const StillUnavailable: Story = {
  render: () => <RouteErrorFixture outcome="still-unavailable" />,
  tags: ['interaction'],
  play: (context) => exerciseRouteRetry(context, { stillUnavailable: true }),
};

export const Closed: Story = {
  render: () => <RouteErrorFixture outcome="closed" />,
  play: (context) => checkRouteWithoutRetry(context, m.platform_closed_heading()),
};

export const NotFound: Story = {
  render: () => <RouteErrorFixture outcome="missing" />,
  play: (context) => checkRouteWithoutRetry(context, m.not_found_heading()),
};
