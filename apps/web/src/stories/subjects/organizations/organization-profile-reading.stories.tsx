import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PeopleReadingPage } from '../../people-reading-page';

const meta = {
  title: 'Subjects/Organizations/Organization Complete Profile',
  id: 'pages-subjects-organization-profile-reading',
  component: PeopleReadingPage,
  args: { family: 'organization', state: 'complete' },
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
    const title = await within(canvasElement).findByRole('heading', { name: m.organization_reader_title() });
    const profile = title.closest<HTMLElement>('[data-slot="organization-reader"]')!;
    const reading = within(profile);
    const works = await reading.findByRole('link', { name: m.subject_works() });
    await expect((works as HTMLAnchorElement).pathname).toMatch(/\/works$/);
    await expect((reading.getByRole('link', { name: m.subject_relations() }) as HTMLAnchorElement).pathname).toMatch(
      /\/relations$/,
    );
    const inspect = profile.querySelector<HTMLButtonElement>('button[data-organization-property="wdt:P1365"]')!;
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const evidence = await reading.findByRole('region', { name: m.organization_reader_inspect() });
    await expect(evidence).toHaveFocus();
    await expect(evidence).toHaveTextContent('1999');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inspect).toHaveFocus());
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
  },
};
export const SparseFacts: Story = { args: { state: 'sparse' } };
export const IndependentRelationFailure: Story = { args: { state: 'relation-failure' } };
