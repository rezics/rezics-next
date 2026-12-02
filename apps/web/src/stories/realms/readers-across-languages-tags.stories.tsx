import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  RealmTagDirectoryObservationContext,
  type RealmTagDirectoryObservation,
} from '../../community/realm-community/tags';
import { interfaceRealmHome, interfaceRealmId, interfaceThreadTitle } from '../../kernel/fake/realm-home-interface';
import { m } from '../../paraglide/messages.js';
import { threadHref } from '../../threads/thread-href';
import { PageStory, pageReady } from '../page';

const tagsPath = `/realms/${interfaceRealmId}?view=tags`;
const discussionThreads = interfaceRealmHome(false).boards.items.flatMap(({ recent }) =>
  recent.state === 'current' ? recent.threads.map(({ thread }) => thread) : [],
);

function discussion(title: string) {
  const thread = discussionThreads.find((entry) => entry.title === title);
  if (!thread) throw new Error(`Missing Realm discussion fixture "${title}".`);
  return { id: thread.id, title, boardId: thread.boardId };
}

const compareTranslations = discussion('How do you compare two translations?');
const favouriteTranslation = discussion(interfaceThreadTitle);
const monthlyReading = discussion('What are you reading this month?');
const littlePrinceReread = discussion('Reading The Little Prince again as an adult');
const shortBookReread = discussion('A short book that rewards a second reading');

const observation = {
  realmId: interfaceRealmId,
  tags: [
    { id: 'monthly-reading', name: 'Monthly Reading', discussions: [monthlyReading] },
    { id: 'notes', name: 'Notes and Annotations', discussions: [monthlyReading, shortBookReread] },
    { id: 'parallel-texts', name: 'Parallel Texts', discussions: [compareTranslations] },
    { id: 'rereads', name: 'Rereads', discussions: [littlePrinceReread, shortBookReread] },
    { id: 'translation', name: 'Translation', discussions: [favouriteTranslation, compareTranslations] },
  ],
} satisfies RealmTagDirectoryObservation;

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Tags',
  id: 'realms-readers-across-languages-tags',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <RealmTagDirectoryObservationContext.Provider value={observation}>
      <PageStory visitor="Signed Out" path={tagsPath} />
    </RealmTagDirectoryObservationContext.Provider>
  ),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function directory(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const main = within(within(context.canvasElement).getByRole('main'));
  return within(await main.findByRole('region', { name: m.subject_tags() }));
}

export const Directory: Story = {
  play: async (context) => {
    const tags = await directory(context);
    const links = tags.getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual([
      'Notes and Annotations',
      'Rereads',
      'Translation',
      'Monthly Reading',
      'Parallel Texts',
    ]);
    await expect(tags.getByRole('button', { name: m.realm_tags_sort_count() })).toHaveAttribute('aria-pressed', 'true');
    await expect(
      within(links[0]!.closest('li')!).getByText(m.realm_tags_topic_count({ count: '2' })),
    ).toBeInTheDocument();
  },
};

export const BrowseTaggedDiscussions: Story = {
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const tags = await directory(context);
    const name = tags.getByRole('button', { name: m.release_search_sort_name() });
    await userEvent.click(name);
    await expect(name).toHaveAttribute('aria-pressed', 'true');
    await expect(tags.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Monthly Reading',
      'Notes and Annotations',
      'Parallel Texts',
      'Rereads',
      'Translation',
    ]);
    const tag = tags.getByRole('link', { name: 'Translation' });
    await expect(tag).toHaveAttribute('href', expect.stringContaining('?view=tags&tag=translation'));
    await userEvent.click(tag);
    const canvas = within(context.canvasElement);
    const results = within(await canvas.findByRole('region', { name: 'Translation' }));
    await expect(results.getAllByRole('link').map((link) => link.textContent)).toEqual([
      favouriteTranslation.title,
      compareTranslations.title,
    ]);
    await expect(canvas.getByRole('link', { name: 'Translation' })).toHaveAttribute('aria-current', 'true');
    const topic = results.getByRole('link', { name: compareTranslations.title });
    await expect(topic).toHaveAttribute('href', expect.stringContaining(threadHref(compareTranslations)));
    await userEvent.click(topic);
    await expect(await canvas.findByRole('heading', { level: 1, name: compareTranslations.title })).toBeVisible();
    await expect(canvas.getByText(/do you read the same chapter side by side/i)).toBeVisible();
  },
};
