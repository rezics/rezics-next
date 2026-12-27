import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  comparingEditions,
  featured,
  prepareManagedDiscussions,
  readingSection,
} from '../../../kernel/fake/managed-classification';
import { linkedModel } from '../../../kernel/fake/realm-discovery';
import { interfaceRealmId, interfaceRealmDiscussionThreads } from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';
import { managedHref, type ManagedFilters } from '../../../community/realm-community/managed-address';
import { threadHref } from '../../../threads/thread-href';
import { PageStory, pageReady } from '../../page';

const first = interfaceRealmDiscussionThreads[0]!;
const comparison = interfaceRealmDiscussionThreads[4]!;
function render(
  query: ManagedFilters | 'thread',
  scenario: Parameters<typeof prepareManagedDiscussions>[0] = 'current',
  accountId = realmSettingsOwnerId,
) {
  const path = query === 'thread' ? threadHref(first) : managedHref('/realms/' + interfaceRealmId, query);
  const prepareFixture = () => {
    const requests = prepareStoryServerRequests();
    const release = prepareManagedDiscussions(scenario);
    return () => {
      release();
      requests();
    };
  };
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accountId}
      path={path}
      prepareFixture={prepareFixture}
    />
  );
}
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Realm classifications',
  id: 'realms-readers-across-languages-managed',
  parameters: { layout: 'fullscreen', admitted: ['realm_thread_tags'] },
  render: render({}),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Directory: Story = {};
export const Section: Story = { render: render({ filters: comparingEditions }) };
export const Combined: Story = {
  render: render({ filters: comparingEditions + ',' + featured, subjectId: linkedModel.id }),
};
export const Parent: Story = { render: render({ filters: readingSection, descendants: 'yes' }) };
export const Sparse: Story = { render: render({ filters: readingSection, descendants: 'yes' }, 'sparse') };
export const Empty: Story = { render: render({}, 'none') };
export const Incomplete: Story = { render: render({}, 'incomplete') };
export const Assignment: Story = { render: render('thread') };
export const Author: Story = { render: render('thread', 'current', first.authorId) };
export const Conflict: Story = { render: render('thread', 'conflict') };
export const LostSave: Story = { render: render('thread', 'lost') };

export const CombineAndReturn: Story = {
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const panel = within(await view.findByRole('complementary', { name: m.collection_filters() }));
    const expand = panel.queryByRole('button', { name: m.collection_filters() });
    if (expand) await userEvent.click(expand);
    for (const name of [/Comparing editions/, /Featured/]) {
      await userEvent.click(await panel.findByRole('checkbox', { name }));
    }
    await userEvent.click(panel.getByRole('link', { name: m.footprint_filter() }));
    await waitFor(() => expect(view.getByRole('heading', { name: m.rcm_managed() })).toHaveFocus());
    const result = await view.findByRole('link', { name: comparison.title! });
    await expect(result.getAttribute('href')).toContain('placeReturn=');
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    await userEvent.click(result);
    await expect(await view.findByRole('button', { name: m.rcm_edit() })).toBeVisible();
  },
};
