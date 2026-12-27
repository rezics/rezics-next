import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { HandoffPage } from './studio-manuscript-handoff-fixture';
import { manuscriptCopy } from '../../../studio/manuscript-editor-copy';
import { titleCopy } from '../../../studio/manuscript-title-copy';
import { chooseSelectOptionByName } from '../../support/select-option';
import { opening } from './studio-manuscript-fixture';

const meta = {
  title: 'Studio/Books/Share editing/Book title',
  id: 'pages-studio-manuscript-title',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Start from The Last Ferry in From Books. Look up @mara for a single editor or @harbor for a specific organization role. Ready To Share shows the reviewed assignment. Open Recipient Draft to use the receiving end of that link. The simulated sessions are independent and send no messages.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const FromBooks: Story = { render: () => <HandoffPage scope="title" scene="books" /> };
export const ReadyToShare: Story = { render: () => <HandoffPage scope="title" scene="assigned" /> };
export const RecipientDraft: Story = { render: () => <HandoffPage scope="title" scene="edit" /> };
export const MissingIdentity: Story = { render: () => <HandoffPage scope="title" scene="unavailable" /> };

export const AssignThenRemove: Story = {
  tags: ['interaction'],
  render: () => <HandoffPage scope="title" scene="choose" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const copy = titleCopy[getLocale()];
    const button = (name: string) => page.findByRole('button', { name });
    await userEvent.type(await page.findByRole('textbox', { name: m.staff_accounts_query() }), '@harbor');
    await userEvent.click(await button(m.access_find_account()));
    await expect(await page.findByText('@harbor')).toBeVisible();
    await expect(await button(copy.assign)).toBeDisabled();
    await chooseSelectOptionByName(page.getByRole('combobox', { name: m.access_role() }), m.access_org_members());
    await userEvent.click(await button(copy.assign));
    await expect(await button(copy.link)).toBeEnabled();
    await expect(page.getByText('@harbor')).toBeVisible();
    await expect(page.getByText(m.access_org_members())).toBeVisible();
    await userEvent.click(await button(m.access_revoke()));
    await expect(await page.findByText(copy.remove)).toBeVisible();
    await userEvent.click(await button(m.access_revoke()));
    await expect(await page.findByText(copy.none)).toBeVisible();
    await expect(page.queryByRole('button', { name: copy.link })).toBeNull();
  },
};

export const RemovedBeforeSave: Story = {
  tags: ['interaction'],
  render: () => <HandoffPage scope="title" scene="revoked" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const copy = titleCopy[getLocale()];
    const name = manuscriptCopy[getLocale()].title;
    const field = await page.findByRole('textbox', { name });
    await expect(field).toHaveValue(opening.title);
    await userEvent.type(field, ' II');
    await userEvent.click(page.getByRole('button', { name: copy.save }));
    await expect(await page.findByText(copy.denied)).toBeVisible();
    await expect(page.queryByRole('textbox', { name })).toBeNull();
    await expect(page.queryByRole('button', { name: m.studio_workspace_retry() })).toBeNull();
  },
};
