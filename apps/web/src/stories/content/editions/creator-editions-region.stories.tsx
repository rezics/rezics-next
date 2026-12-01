import type { Meta, StoryObj } from '@storybook/react-vite';
import { CreatorEditionsExample } from './creator-editions-fixtures';
import * as page from './creator-editions.stories';

const meta = {
  title: 'Content/Editions/Creator Editions Workflow',
  id: 'patterns-content-creatoreditions',
  tags: ['!dev', '!test'],
  component: CreatorEditionsExample,
  parameters: { layout: 'fullscreen' },
  args: { state: 'editions', shell: false },
} satisfies Meta<typeof CreatorEditionsExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Editions: Story = { ...page.Editions };
export const Sparse: Story = { ...page.Sparse };
export const Denied: Story = { ...page.Denied };
export const Unavailable: Story = { ...page.Unavailable };
export const Empty: Story = { ...page.Empty };
export const Loading: Story = { ...page.Loading };
export const SignIn: Story = { ...page.SignIn };
