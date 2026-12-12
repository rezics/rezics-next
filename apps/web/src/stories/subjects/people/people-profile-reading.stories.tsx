import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PeopleReadingPage } from './people-reading-page';

const meta = {
  title: 'Subjects/People/People Complete Profile',
  id: 'pages-subjects-people-profile-reading',
  component: PeopleReadingPage,
  args: { family: 'person', state: 'complete' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Invented permitted biographies, portraits and native-format credits served through the complete application route. Sparse facts and an independently failed relation keep their own reading states. Use the shared viewport, theme and all eight locale controls. These examples are interface fixtures; native and browser acceptance is deferred to the verifier.',
      },
    },
  },
} satisfies Meta<typeof PeopleReadingPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Complete: Story = {
  play: async ({ canvasElement }) => {
    const title = await within(canvasElement).findByRole('heading', { name: m.person_reader_title() });
    const reading = title.closest<HTMLElement>('[data-slot="person-reader"]')!;
    const credits = await within(reading).findByRole('link', { name: m.showcase_people_credits() });
    await expect((credits as HTMLAnchorElement).hash).toBe('#connections');
    await expect(reading.querySelector('[data-slot="person-reader-biography"]')).toBeVisible();
    await expect(reading.querySelector('[data-slot="person-reader-occupations"]')).toBeVisible();
    await expect(reading.querySelector('form')).toBeNull();
  },
};
export const SparseFacts: Story = { args: { state: 'sparse' } };
export const IndependentRelationFailure: Story = { args: { state: 'relation-failure' } };
