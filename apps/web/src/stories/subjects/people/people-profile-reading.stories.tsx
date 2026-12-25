import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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
    const facts = await within(reading).findByRole('link', { name: m.person_reader_more() });
    await expect((facts as HTMLAnchorElement).pathname).toMatch(/\/details$/);
    await expect(reading.querySelector('[data-slot="person-reader-biography"]')).toBeVisible();
    await expect(reading.querySelector('[data-slot="person-reader-occupations"]')).toBeVisible();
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
export const NameOnly: Story = { name: 'Name only', args: { state: 'name-only' } };
export const IndependentRelationFailure: Story = {
  name: 'Related works unavailable',
  args: { state: 'relation-failure' },
};

export const NameReturn: Story = {
  name: 'Find a Japanese spelling and return from Sources',
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const title = await page.findByRole('heading', { name: m.person_reader_title() });
    const profile = title.closest<HTMLElement>('[data-slot="person-reader"]')!;
    const panel = profile.querySelector<HTMLElement>('#supplied-names')!;
    await toggleSubjectDisclosure(panel.querySelector('summary')!, true);
    const input = within(panel).getByRole('searchbox', { name: m.people_names_filter() });
    await userEvent.type(input, '佐藤ミラ');
    const spelling = await within(panel).findByText('佐藤ミラ', { selector: '[data-supplied-name]' });
    const copy = spelling.closest('li')!.querySelector('button')!;
    copy.focus();
    await expect(copy).toHaveFocus();
    const sources = within(panel).getByRole('link', { name: m.work_names_sources() });
    sources.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: m.subject_sources() });
    const back = await page.findByRole('link', { name: m.subject_synopsis_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: m.person_reader_title() });
    await waitFor(() => {
      const returned = canvasElement.querySelector<HTMLElement>('#supplied-names')!;
      expect(returned.querySelector('input')).toHaveValue('佐藤ミラ');
      expect(returned.querySelector('[data-name-language="ja"] li button')).toHaveFocus();
      expect(canvasElement.querySelector('[data-slot="people-profile-details"]')).not.toHaveAttribute('open');
    });
  },
};
