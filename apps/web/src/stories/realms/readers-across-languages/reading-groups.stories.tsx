import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { participationAccountId } from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady } from '../../page';
import { groupName, groups, readingGroups, west } from './reading-groups';

const meta = {
  title: 'Realms/Choosing a reading group',
  id: 'realms-reading-groups',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Fictional public reading groups for The Little Prince. The first thread lasts for this visit only.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SameName: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      path="/realms/directory?view=all"
      prepareFixture={readingGroups}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const directory = within(await within(main).findByRole('region', { name: m.realm_directory_all() }));
    for (const { address, realmId } of groups) {
      const reference = address ? `r/${address}` : m.realm_place_id({ id: realmId });
      await expect(await directory.findByRole('link', { name: `${groupName} ${reference}` })).toHaveAttribute(
        'href',
        `/${getLocale()}/realms/${realmId}`,
      );
    }
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const FirstThread: Story = {
  ...SameName,
  name: 'A visitor opens the first discussion in the west group',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const home = `/${getLocale()}/realms/${west}`;
    const title = 'The promise to the fox';
    const detail = 'Why does the fox ask the prince to come back at the same hour?';
    const link = await canvas.findByRole('link', { name: `${groupName} r/fox-west` });
    link.focus();
    await userEvent.keyboard('{Enter}');
    const group = within(await canvas.findByRole('region', { name: groupName }));
    await expect(group.getByText('r/fox-west')).toBeVisible();
    await userEvent.click(await group.findByRole('link', { name: m.board_start_thread() }));
    const input = await canvas.findByRole('textbox', { name: m.thread_title_label() });
    await expect(within(canvas.getByRole('article')).getByText('r/fox-west')).toBeVisible();
    await userEvent.type(input, title);
    await userEvent.click(await canvas.findByRole('textbox', { name: m.thread_new_body_label() }));
    await userEvent.keyboard(detail);
    const send = canvas.getByRole('button', { name: m.own_drafts_publish() });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(await canvas.findByText(detail)).toBeVisible();
    const trail = within(canvas.getByRole('navigation', { name: m.board_context_label() }));
    const back = trail.getByRole('link', { name: groupName });
    await expect(back).toHaveAttribute('href', home);
    await userEvent.click(back);
    const recent = within(await canvas.findByRole('region', { name: m.realm_board_recent() }));
    const posted = await recent.findByRole('link', { name: title });
    await expect(new URL(posted.getAttribute('href')!, document.baseURI).searchParams.get('placeReturn')).toBe(home);
  },
};

const withdrawn = () => readingGroups(true);
export const AccessChanges: Story = {
  name: 'Posting access changes on entry',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      path={`/realms/${west}`}
      prepareFixture={withdrawn}
    />
  ),
};

export const ReturnWhenUnavailable: Story = {
  ...AccessChanges,
  name: 'Return to the same group after access changes',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.board_start_thread() }));
    const back = await canvas.findByRole('link', { name: m.realm_place_return() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/realms/${west}`);
    await expect(canvas.queryByRole('textbox', { name: m.thread_title_label() })).toBeNull();
    await userEvent.click(back);
    await expect(await canvas.findByText('r/fox-west')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.board_start_thread() })).toBeNull();
  },
};
