import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';

const meta = { title: 'Pages/Library/Public collection filters', component: PageStory } satisfies Meta<
  typeof PageStory
>;
export default meta;
export const Browse: StoryObj<typeof meta> = {
  args: { path: '/collections', visitor: 'Signed Out' },
};
export const RetainAndChange: StoryObj<typeof meta> = {
  args: {
    path: '/collections?curator=0192f3a0-6c1e-7b2a-9d4e-00000000bbbb&subject=0192f3a0-6c1e-7b2a-9d4e-00000000cccc',
    visitor: 'Signed Out',
  },
};
