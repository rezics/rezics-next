import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';
import { prepareStaffFixture, staffViewer } from '../workspace/fixture';

const meta = {
  title: 'Staff/Moderation/My Tasks',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      path="/platform/staff?view=tasks"
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      prepareFixture={() => prepareStaffFixture()}
    />
  ),
} satisfies Meta;
export default meta;

export const AssignmentsAndTransfers: StoryObj<typeof meta> = {};
