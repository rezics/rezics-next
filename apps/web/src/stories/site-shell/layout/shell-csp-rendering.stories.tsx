import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { AppShell } from '../../../shell/app-shell';
import { m } from '../../../paraglide/messages.js';
import { PatternStory, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Site Shell/Layout/CSP Rendering',
  id: 'patterns-app-shell-csp-rendering',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function CspShellPreview() {
  return (
    <PatternStory visitor="Signed Out" path={pagePaths.home}>
      <AppShell communities={null} search={<input aria-label="Search" />}>
        <h1 className="text-2xl font-semibold">{m.nav_home()}</h1>
        <p className="mt-3 text-muted-foreground">Choose a destination from the shared shell.</p>
      </AppShell>
    </PatternStory>
  );
}

export const Navigation: Story = {
  tags: ['!dev'],
  parameters: {
    docs: {
      description: {
        story: 'Retained shell fixture. Review the current signed-out shell in patterns-app-shell--signed-out.',
      },
    },
  },
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await view.findByRole('navigation', { name: m.shell_phone_tabs() });
    await view.findByRole('link', { name: m.shell_you() });
    await expect(view.getByRole('heading', { name: m.nav_home() })).toBeVisible();
  },
  render: () => <CspShellPreview />,
};
