import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { littlePrinceRealm, littlePrinceWork } from '../../../kernel/fake/little-prince-readers';
import boardRealmThreadRecording from '../../../kernel/recorded/board-realm-thread.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { threadHref } from '../../../threads/thread-href';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Realms/Realm - Little Prince Readers',
  id: 'pages-community-realm-board',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A reading group for one book. The illustrative Realm home connects the recorded work and edition discussion through the application routes.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function discussionReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  const title = await view.findByRole('heading', { level: 1, name: thread });
  const contextLine = await view.findByRole('navigation', { name: m.board_context_label() });
  const realmLink = await within(contextLine).findByRole('link', { name: littlePrinceRealm.title });
  expect(contextLine.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  return realmLink;
}

const thread = boardRealmThreadRecording.thread.title;
const realmPath = `/realms/${littlePrinceRealm.realmId}`;
const threadPath = threadHref(boardRealmThreadRecording.thread);

async function home(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await view.findByRole('heading', { level: 1, name: littlePrinceRealm.title });
  return view;
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={realmPath} />,
  play: async (context) => {
    const view = await home(context);
    await view.findByRole('link', { name: thread });
  },
};

export const Guest: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
};

export const OpenPublications: Story = {
  tags: ['!dev', 'interaction'],
  render: Home.render!,
  play: async (context) => {
    const view = await home(context);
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

export const ThreadSignedOut = {
  name: 'Discussion · Choosing an edition',
  play: async (context) => void (await discussionReady(context)),
  render: () => <PageStory visitor="Signed Out" path={threadPath} />,
} satisfies Story;

export const ThreadSignedIn: Story = {
  name: 'Discussion · Signed in',
  play: ThreadSignedOut.play,
  render: () => <PageStory visitor="Signed In" path={threadPath} />,
};

export const EditionDiscussionVisit: Story = {
  name: 'Home to the edition discussion and back',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await home(context);
    await userEvent.click(await view.findByRole('link', { name: thread }));
    const returnLink = await discussionReady(context);
    const opening = context.canvasElement.querySelector('[data-block-id="edition-question"]');
    await expect(opening).toHaveTextContent('I have never read it. Is there an edition you would start with?');
    await userEvent.click(returnLink);
    await home(context);
  },
};
