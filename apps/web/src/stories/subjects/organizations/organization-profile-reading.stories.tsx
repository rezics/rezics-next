import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { organizationHistoryVisitReturn } from '../../../features/pages/subject-visit-navigation';
import { peopleReadingIds } from '../../../kernel/fake/people-reading';
import { toggleSubjectDisclosure } from '../open-view';
import { m } from '../../../paraglide/messages.js';
import { PeopleReadingPage } from '../people/people-reading-page';

const meta = {
  title: 'Subjects/Organizations/Organization profile',
  id: 'pages-subjects-organization-profile-reading',
  component: PeopleReadingPage,
  args: { family: 'organization', state: 'complete' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'An animation studio’s history, predecessor and production credits.',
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
    const title = await within(canvasElement).findByRole('heading', { name: m.organization_reader_title() });
    const profile = title.closest<HTMLElement>('[data-slot="organization-reader"]')!;
    const reading = within(profile);
    const toggle = profile.querySelector<HTMLElement>('[data-slot="people-profile-details"] > summary')!;
    await expect(reading.queryByRole('button', { name: m.organization_reader_inspect() })).toBeNull();
    await toggleSubjectDisclosure(toggle, true);
    const works = await reading.findByRole('link', { name: m.subject_works() });
    await expect((works as HTMLAnchorElement).pathname).toMatch(/\/works$/);
    await expect((reading.getByRole('link', { name: m.subject_relations() }) as HTMLAnchorElement).pathname).toMatch(
      /\/relations$/,
    );
    const host = canvasElement.ownerDocument.location.href;
    const predecessor = await reading.findByRole('link', { name: /^(Lantern Workshop|灯籠工房)$/ });
    const row = within(predecessor.closest('li')!);
    const inspect = await row.findByRole('button', { name: m.organization_reader_inspect() });
    inspect.focus();
    await expect(inspect).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const evidence = await row.findByRole('region', { name: m.organization_reader_inspect() });
    await expect(evidence).toHaveFocus();
    await expect(evidence).toHaveTextContent('1999');
    await expect(evidence).toHaveTextContent('https://people-reading.example/catalogue');
    await expect(inspect).toHaveAttribute('aria-expanded', 'true');
    const edit = within(evidence).getByRole('link', { name: m.facts_title() }) as HTMLAnchorElement;
    const address = new URL(edit.href);
    await expect(address.pathname).toContain('/subjects/' + peopleReadingIds.organization + '/');
    await expect(address.pathname).toMatch(/\/edit$/);
    await expect(address.searchParams.get('property')).toBe('wdt:P1365');
    await expect(address.searchParams.get('statement')).toBe(inspect.dataset.organizationCandidate);
    const via = new URL(address.searchParams.get('via')!, host);
    await expect(organizationHistoryVisitReturn(via.hash)).toMatchObject({
      holder: peopleReadingIds.organization,
      context: address.searchParams.get('context'),
      property: 'wdt:P1365',
      candidate: inspect.dataset.organizationCandidate,
      focus: 'keyboard',
    });
    await expect(canvasElement.ownerDocument.location.href).toBe(host);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inspect).toHaveFocus());
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await expect(evidence).not.toBeInTheDocument();
    await userEvent.keyboard(' ');
    const reopened = await row.findByRole('region', { name: m.organization_reader_inspect() });
    await expect(reopened).toHaveFocus();
    await userEvent.click(within(reopened).getByRole('button', { name: m.organization_reader_return() }));
    await waitFor(() => expect(inspect).toHaveFocus());
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await toggleSubjectDisclosure(toggle, false);
  },
};
export const SparseFacts: Story = { name: 'Limited information', args: { state: 'sparse' } };
export const IndependentRelationFailure: Story = {
  name: 'Related works unavailable',
  args: { state: 'relation-failure' },
};
