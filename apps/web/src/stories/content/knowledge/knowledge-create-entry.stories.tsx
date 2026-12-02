import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { storySubjects } from '../../../kernel/story-subjects';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Choose a Subject',
  id: 'pages-knowledge-create-entry',
  render: () => <PageStory visitor="Signed Out" path="/knowledge/new" />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The installed private-document entry and the sign-in return to the selected Subject.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const subject = storySubjects[2];

export const ChooseSubject: Story = {
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByRole('heading', { level: 1, name: m.knowledge_private_create_kind() })).toBeVisible();
    await expect(main.getByRole('button', { name: m.knowledge_private_choose_notebook() })).toBeDisabled();
  },
};

export const SignedOutHandoff: Story = {
  tags: ['!dev'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const picker = await main.findByRole('combobox', { name: m.search_label() });
    const title = pickText(subject.labels, getLocale()).text;
    await userEvent.type(picker, title);
    const popup = within(
      await within(canvasElement.ownerDocument.body).findByRole('listbox', { name: m.search_label() }),
    );
    await userEvent.click(await popup.findByRole('option', { name: (name) => name.includes(title) }));
    await userEvent.click(main.getByRole('button', { name: m.knowledge_private_choose_notebook() }));

    await expect(await main.findByText(m.knowledge_private_signed_out())).toBeVisible();
    const signIn = await main.findByRole('link', { name: m.knowledge_private_sign_in() });
    const href = new URL(signIn.getAttribute('href')!, window.location.origin);
    const returnTo = new URL(href.searchParams.get('return_to')!, window.location.origin);
    await expect(returnTo.pathname).toMatch(/\/knowledge\/new$/);
    await expect(returnTo.searchParams.get('subjectId')).toBe(subject.id);
  },
};
