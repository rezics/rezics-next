import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { littlePrinceRealm, littlePrinceSpace, littlePrinceWork } from '../../kernel/fake/little-prince-readers';
import boardRealmRecording from '../../kernel/recorded/board-realm.json';
import boardRealmThreadRecording from '../../kernel/recorded/board-realm-thread.json';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { threadHref } from '../../threads/thread-href';
import { PageStory, pageReady } from '../page';

const meta = {
  title: 'Realms/Realm - Little Prince Readers',
  id: 'pages-community-realm-board',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A reading group for one book. The illustrative Realm home connects the recorded work, board and edition discussion through the application routes.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** The line above the title names the Realm, then the board on a thread page; each is a link. */
function crumbReady(heading: string, names: readonly string[]) {
  return async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const title = await view.findByRole('heading', { level: 1, name: heading });
    const line = await view.findByRole('navigation', { name: m.board_context_label() });
    for (const name of names) await within(line).findByRole('link', { name });
    expect(line.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  };
}

const realm = littlePrinceRealm.title;
const board = boardRealmRecording.board.title;
const thread = boardRealmThreadRecording.thread.title;
const boardId = boardRealmRecording.board.id;
const realmPath = `/realms/${littlePrinceRealm.realmId}`;
const boardPath = `/audiences/${boardId}`;
const threadPath = threadHref(boardRealmThreadRecording.thread);

function boardReturn() {
  return `/${getLocale()}/spaces/${littlePrinceSpace.address}?node=boards#realm-board-${boardId}`;
}

async function home(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await view.findByRole('heading', { level: 1, name: littlePrinceSpace.title });
  await view.findByRole('heading', { level: 2, name: realm });
  return view;
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await home(context);
    await view.findByRole('link', { name: thread });
    await userEvent.click(view.getByRole('link', { name: m.realm_view_publications() }));
    const publications = within(await view.findByRole('region', { name: m.realm_published_heading() }));
    await publications.findByRole('link', { name: pickText(littlePrinceWork.labels, getLocale(), 'en').text });
  },
};

export const Catalogue: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}#realm-catalogue-works`} />,
  play: async (context) => {
    const view = await home(context);
    await view.findByRole('heading', { level: 2, name: m.realm_catalogue_works_heading() });
    const results = context.canvasElement.querySelector<HTMLElement>('#search-results');
    if (!results) throw new Error('The Realm catalogue has no results region.');
    await within(results).findByRole('link', { name: pickText(littlePrinceWork.labels, getLocale(), 'en').text });
  },
};

export const BoardSignedOut: Story = {
  name: 'Board · Reading room',
  play: async (context) => {
    await crumbReady(board, [realm])(context);
    const link = within(context.canvasElement).getByRole('link', { name: m.realm_reading_return() });
    expect(link).toHaveAttribute('href', boardReturn());
  },
  render: () => (
    <PageStory visitor="Signed Out" path={`${boardPath}?${new URLSearchParams({ returnTo: boardReturn() })}`} />
  ),
};

export const ThreadSignedOut: Story = {
  name: 'Discussion · Choosing an edition',
  play: crumbReady(thread, [realm, board]),
  render: () => <PageStory visitor="Signed Out" path={threadPath} />,
};

export const BoardSignedIn: Story = {
  name: 'Board · Signed in',
  play: crumbReady(board, [realm]),
  render: () => <PageStory visitor="Signed In" path={boardPath} />,
};

export const ThreadSignedIn: Story = {
  name: 'Discussion · Signed in',
  play: crumbReady(thread, [realm, board]),
  render: () => <PageStory visitor="Signed In" path={threadPath} />,
};

export const EditionDiscussionVisit: Story = {
  name: 'Home to the edition discussion and back',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await home(context);
    const canvas = within(context.canvasElement);
    const address = location.href;
    await userEvent.click(await view.findByRole('link', { name: thread }));
    await canvas.findByRole('heading', { level: 1, name: thread });
    await canvas.findByText('I have never read it. Is there an edition you would start with?');
    await userEvent.click(canvas.getByRole('link', { name: m.board_reading_return() }));
    await canvas.findByRole('heading', { level: 1, name: board });
    await userEvent.click(canvas.getByRole('link', { name: m.realm_reading_return() }));
    await home(context);
    await expect(location.href).toBe(address);
  },
};
