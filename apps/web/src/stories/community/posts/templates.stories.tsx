import type { Meta, StoryObj } from '@storybook/react-vite';
import { enableTemplateLibrary, journalId } from '../../../kernel/fake/templates';
import { PageStory } from '../../page';

const meta = {
  title: 'Community/Posts/Templates',
  parameters: { layout: 'fullscreen' },
  beforeEach: enableTemplateLibrary,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const page = (path: string) => <PageStory visitor="Signed In" credentialMode="session" path={path} />;
export const Gallery: Story = { render: () => page('/templates') };
export const ReadingJournal: Story = { render: () => page('/templates/' + journalId + '?revision=3') };
export const WithdrawnVersion: Story = { render: () => page('/templates/' + journalId + '?revision=2') };
