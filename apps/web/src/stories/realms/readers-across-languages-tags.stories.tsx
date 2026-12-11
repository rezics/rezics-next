import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { translationTag } from '../../kernel/fake/realm-discovery';
import { interfaceRealmId } from '../../kernel/fake/realm-home-interface';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { threadLocation } from '../../threads/thread-href';
import { PageStory, pageReady } from '../page';

const tagsPath = `/realms/${interfaceRealmId}?view=tags`;
const selectedPath = `${tagsPath}&tag=${translationTag.id}`;
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Tags',
  id: 'realms-readers-across-languages-tags',
  parameters: { layout: 'fullscreen', admitted: ['realm_thread_tags'] },
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={tagsPath} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function directory(context: { canvasElement: HTMLElement }, admitted = true) {
  await pageReady(context);
  const main = within(within(context.canvasElement).getByRole('main'));
  if (admitted) await main.findByRole('link', { name: translationTag.name });
  else await main.findByText(m.realm_tags_unavailable());
  return within(main.getByRole('region', { name: m.subject_tags() }));
}

export const Directory: Story = {
  play: async (context) => {
    const tags = await directory(context);
    const translation = await tags.findByRole('link', { name: translationTag.name });
    await expect(translation).toHaveAccessibleDescription(m.realm_tags_minimum_topic_count({ count: '2' }));
    await expect(tags.getByRole('link', { name: 'Monthly reading' })).toHaveAccessibleDescription(
      m.rw_discover_one_topic(),
    );
    await expect(tags.queryByRole('button', { name: m.realm_tags_sort_count() })).toBeNull();
    await expect(tags.getAllByRole('listitem')).toHaveLength(6);
  },
};

export const Selected: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={selectedPath} />,
};

export const BrowseTaggedDiscussions: Story = {
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const tags = await directory(context);
    const tag = await tags.findByRole('link', { name: translationTag.name });
    await expect(tag).toHaveAttribute('href', expect.stringContaining(`?view=tags&tag=${translationTag.id}`));
    await userEvent.click(tag);
    const canvas = within(context.canvasElement);
    const results = within(await canvas.findByRole('region', { name: translationTag.name }));
    await expect(results.getByRole('link', { name: m.rw_discover_concept() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/subjects/${translationTag.id}/`),
    );
    await expect(canvas.getByRole('link', { name: translationTag.name })).toHaveAttribute('aria-current', 'true');
    await userEvent.click(canvas.getByRole('link', { name: m.prq_next() }));
    await expect(await canvas.findByRole('link', { name: 'Annotated editions' })).toBeVisible();
    const selected = translationTag.discussions[1]!;
    const topic = canvas.getByRole('link', { name: selected.title });
    await expect(topic).toHaveAttribute('href', threadLocation(getLocale(), selected));
    await userEvent.click(topic);
    await expect(await canvas.findByRole('heading', { level: 1, name: selected.title })).toBeVisible();
  },
};

export const ExpiredSelection: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`${selectedPath}&threadCursor=expired`} />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const restart = await view.findByRole('link', { name: m.realm_shelf_restart() });
    await expect(restart).toHaveAttribute('href', expect.stringContaining(`?view=tags&tag=${translationTag.id}`));
    await userEvent.click(restart);
    await expect(await view.findByRole('region', { name: translationTag.name })).toBeVisible();
  },
};

export const WithoutGrant: Story = {
  parameters: { admitted: [] },
  play: async (context) => {
    const tags = await directory(context, false);
    await expect(await tags.findByText(m.realm_tags_unavailable())).toBeVisible();
    await expect(tags.queryByRole('link', { name: translationTag.name })).toBeNull();
  },
};
