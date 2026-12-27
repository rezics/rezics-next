import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { participationAccountId } from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { eastAddress, groupName, groups, readingGroups, west, westAddress } from './reading-groups';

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

const savedVisit = () => readingGroups('saved-address');
const bookmark = `/realms/by-address/${eastAddress}`;

async function missingAddress(canvasElement: HTMLElement) {
  const main = within(await within(canvasElement).findByRole('main'));
  await expect(await main.findByRole('heading', { level: 1, name: m.not_found_heading() })).toBeVisible();
  await expect(main.getByText(m.realm_address_missing())).toBeVisible();
  await expect(main.queryByText(groupName)).toBeNull();
  await expect(main.queryByRole('button', { name: m.realm_join() })).toBeNull();
  await expect(main.queryByRole('button', { name: m.board_start_thread() })).toBeNull();
  const browse = main.getByRole('link', { name: m.realm_picker_browse() });
  await expect(browse).toHaveAttribute('href', `/${getLocale()}/realms/directory?view=all`);
  return browse;
}

export const SavedAddress: Story = {
  name: 'A saved Realm address cannot be opened',
  parameters: {
    docs: {
      description: {
        story:
          'Last month’s link was r/fox-east. Only a different group with the same name, r/fox-west, is listed now.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={bookmark} prepareFixture={savedVisit} />,
  play: async ({ canvasElement }) => {
    await missingAddress(canvasElement);
  },
};

export const PublicNamesake: Story = {
  name: 'A different public group with the same name',
  render: () => (
    <PageStory visitor="Signed Out" path={`/realms/by-address/${westAddress}`} prepareFixture={savedVisit} />
  ),
  play: async ({ canvas }) => {
    const group = within(await canvas.findByRole('region', { name: groupName }));
    await expect(group.getByText(`r/${westAddress}`)).toBeVisible();
  },
};

let guestPage: PageStoryContext | undefined;
function rememberGuestPage(page: PageStoryContext) {
  guestPage = page;
  return () => {
    if (guestPage === page) guestPage = undefined;
  };
}

export const BrowseAfterMissingAddress: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory visitor="Signed Out" path={bookmark} prepareFixture={savedVisit} onReady={rememberGuestPage} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const browse = await missingAddress(canvasElement);
    if (!guestPage) throw new Error('The guest route did not mount.');
    const { router } = guestPage;
    const saved = `/${getLocale()}${bookmark}`;
    await expect(router.state.location.publicHref).toBe(saved);
    await expect(within(canvas.getByRole('main')).getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(saved)}`,
    );
    browse.focus();
    await userEvent.keyboard('{Enter}');
    const directory = within(await canvas.findByRole('region', { name: m.realm_directory_all() }));
    const namesake = await directory.findByRole('link', { name: `${groupName} r/${westAddress}` });
    await expect(namesake).toHaveAttribute('href', `/${getLocale()}/realms/${west}`);
    await expect(directory.queryByText(`r/${eastAddress}`)).toBeNull();
    await userEvent.click(namesake);
    const group = within(await canvas.findByRole('region', { name: groupName }));
    await expect(group.getByText(`r/${westAddress}`)).toBeVisible();
    await expect(router.state.location.publicHref).toBe(`/${getLocale()}/realms/by-address/${westAddress}`);
    router.history.back();
    await canvas.findByRole('region', { name: m.realm_directory_all() });
    router.history.back();
    await missingAddress(canvasElement);
    await expect(router.state.location.publicHref).toBe(saved);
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

const withdrawn = () => readingGroups('withdraw');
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
