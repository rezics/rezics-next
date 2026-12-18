import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { toggleSubjectDisclosure } from '../open-view';
import { m } from '../../../paraglide/messages.js';
import { PeopleReadingPage } from './people-reading-page';

const meta = {
  title: 'Subjects/People/Person profile',
  id: 'pages-subjects-people-profile-reading',
  component: PeopleReadingPage,
  args: { family: 'person', state: 'complete' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'An animation director’s biography, occupations and film credits.',
      },
    },
  },
} satisfies Meta<typeof PeopleReadingPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Complete: Story = {};
export const ProfileDetails: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const title = await within(canvasElement).findByRole('heading', { name: m.person_reader_title() });
    const reading = title.closest<HTMLElement>('[data-slot="person-reader"]')!;
    const toggle = reading.querySelector<HTMLElement>('[data-slot="people-profile-details"] > summary')!;
    await expect(within(reading).queryByRole('link', { name: m.value_why() })).toBeNull();
    await toggleSubjectDisclosure(toggle, true);
    await expect((await within(reading).findAllByRole('link', { name: m.value_why() }))[0]).toBeVisible();
    const credits = await within(reading).findByRole('link', { name: m.showcase_people_credits() });
    await expect((credits as HTMLAnchorElement).hash).toBe('#connections');
    await expect(reading.querySelector('[data-slot="person-reader-biography"]')).toBeVisible();
    await expect(reading.querySelector('[data-slot="person-reader-occupations"]')).toBeVisible();
    await expect(reading.querySelector('form')).toBeNull();
    await toggleSubjectDisclosure(toggle, false);
    const directed = canvasElement.querySelector<HTMLElement>('#director')!;
    const sources = directed.querySelector<HTMLElement>('[data-slot="credit-sources-toggle"]')!;
    await expect(directed.querySelectorAll('button[data-credit-statement]')).toHaveLength(6);
    await expect(within(directed).queryByRole('button', { name: m.credit_inspect() })).toBeNull();
    await userEvent.click(sources);
    await expect((await within(directed).findAllByRole('button', { name: m.credit_inspect() }))[0]).toBeVisible();
    await userEvent.click(sources);
    await expect(within(directed).queryByRole('button', { name: m.credit_inspect() })).toBeNull();
  },
};
export const SparseFacts: Story = { name: 'Limited information', args: { state: 'sparse' } };
export const IndependentRelationFailure: Story = {
  name: 'Related works unavailable',
  args: { state: 'relation-failure' },
};
