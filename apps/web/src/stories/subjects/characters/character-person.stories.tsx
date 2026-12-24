import type { Meta, StoryObj } from '@storybook/react-vite';
import { PeopleReadingPage } from '../people/people-reading-page';

const meta = {
  title: 'Subjects/Characters/Character and performer',
  id: 'pages-subjects-character-and-person-composition',
  component: PeopleReadingPage,
  args: { family: 'character', state: 'performance' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Sora and Mira Sato share one film. Follow The Harbour Letters to check who voiced Sora.',
      },
    },
  },
} satisfies Meta<typeof PeopleReadingPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Character: Story = {};
export const Person: Story = { args: { family: 'person' } };
