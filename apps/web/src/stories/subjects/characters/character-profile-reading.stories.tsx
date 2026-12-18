import type { Meta, StoryObj } from '@storybook/react-vite';
import { PeopleReadingPage } from '../people/people-reading-page';

const meta = {
  title: 'Subjects/Characters/Character profile',
  id: 'pages-subjects-character-profile-reading',
  component: PeopleReadingPage,
  args: { family: 'character', state: 'complete' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'A character’s biography, appearances and related characters.',
      },
    },
  },
} satisfies Meta<typeof PeopleReadingPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Complete: Story = {};
export const SparseFacts: Story = { name: 'Limited information', args: { state: 'sparse' } };
export const IndependentRelationFailure: Story = {
  name: 'Related works unavailable',
  args: { state: 'relation-failure' },
};
