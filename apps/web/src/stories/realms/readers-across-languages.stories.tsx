import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  interfaceBoardId,
  interfaceBoardTitle,
  interfaceRealmId,
  interfaceRealmTitle,
  interfaceSpaceAddress,
  interfaceSpaceTitle,
  interfaceThreadTitle,
  interfaceWork,
} from '../../kernel/fake/realm-home-interface';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory, pageReady } from '../page';

const meta = {
  title: 'Realms/Realm - Readers Across Languages',
  id: 'realms-readers-across-languages',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A fictional Realm carried by The Evening Reading Room. The application routes use illustrative Realm, Board and discussion data and one recorded Subject. Explore the catalogue, open a discussion and follow the links back to the Realm.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = { canvasElement: HTMLElement };

const realmPath = `/realms/${interfaceRealmId}`;
const spacePath = `/spaces/${interfaceSpaceAddress}`;

function workName() {
  return pickText(interfaceWork.labels, getLocale(), 'en').text;
}

async function realmHome(context: Canvas) {
  await pageReady(context);
  const main = within(context.canvasElement).getByRole('main');
  const view = within(main);
  await expect(await view.findByRole('heading', { level: 1, name: interfaceSpaceTitle })).toBeVisible();
  await expect(view.getByRole('heading', { level: 2, name: interfaceRealmTitle })).toBeVisible();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return view;
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    await expect(view.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    const published = within(view.getByRole('region', { name: m.realm_published_heading() }));
    await expect(published.getByRole('link', { name: workName() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.community_manage() })).toBeNull();
  },
};

function boardPath() {
  const returnTo = `/${getLocale()}${spacePath}?node=boards#realm-board-${interfaceBoardId}`;
  return `/boards/${interfaceBoardId}?${new URLSearchParams({ returnTo })}`;
}

export const Boards: Story = {
  name: 'Boards · Reading together',
  render: () => <PageStory visitor="Signed Out" path={boardPath()} />,
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: interfaceBoardTitle })).toBeVisible();
    await expect(view.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_reading_return() })).toBeVisible();
  },
};

export const Catalogue: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}#realm-catalogue-works`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const heading = view.getByRole('heading', { level: 2, name: m.realm_catalogue_works_heading() });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAttribute('id', 'realm-catalogue-works');
    const results = context.canvasElement.querySelector<HTMLElement>('#search-results');
    if (!results) throw new Error('The Realm catalogue has no results region.');
    await expect(await within(results).findByRole('link', { name: workName() }, { timeout: 5000 })).toBeVisible();
  },
};

export const Member: Story = {
  name: 'Home · signed-in member',
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const membership = within(view.getByRole('region', { name: m.realm_membership_label() }));
    await expect(await membership.findByText(m.realm_state_member())).toBeVisible();
  },
};

export const DiscussionVisit: Story = {
  name: 'Home to discussion and back',
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const view = await realmHome(context);
    const sections = within(view.getByRole('navigation', { name: m.community_page_navigation() }));
    const address = location.href;
    await userEvent.click(sections.getByRole('button', { name: m.realm_boards_heading() }));
    await expect(view.getByRole('heading', { name: m.realm_boards_heading() })).toHaveFocus();
    await userEvent.click(view.getByRole('link', { name: interfaceThreadTitle }));
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle })).toBeVisible();
    await expect(canvas.getByText('Which translation would you read again?')).toBeVisible();

    await userEvent.click(canvas.getByRole('link', { name: m.board_reading_return() }));
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceBoardTitle })).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: m.realm_reading_return() }));
    await realmHome(context);
    await expect(location.href).toBe(address);
  },
};
