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
  accountId: string | null = realmSettingsOwnerId,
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
      visitor={accountId ? 'Signed In' : 'Signed Out'}
      credentialMode={accountId ? 'session' : 'anonymous'}
      {...(accountId ? { accountId } : {})}
      path={path}
      prepareFixture={prepareFixture}
    />
  );
}
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Realm classifications',
  id: 'realms-readers-across-languages-managed',
  parameters: { layout: 'fullscreen', admitted: ['realm_discussion_classification'] },
  render: render({}),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await waitFor(
      () => {
        const ready =
          context.canvasElement.querySelector(
            '[data-discovery-heading="results"], [data-slot="thread-classification"]',
          ) ?? view.queryByRole('link', { name: m.rcm_sign_in() });
        expect(ready).toBeVisible();
      },
      { timeout: 8000 },
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Directory: Story = {};
const publicDirectory = { admitted: ['realm_discussion_directory'] };
const combined = { filters: comparingEditions + ',' + featured, subjectId: linkedModel.id };
export const Guest: Story = { parameters: publicDirectory, render: render(combined, 'current', null) };
export const RefineModel: Story = {
  tags: ['interaction', '!dev'],
  parameters: publicDirectory,
  render: render({ subjectId: linkedModel.id }, 'current', null),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const directory = () => view.findByRole('navigation', { name: m.rcm_browse() });
    await expect(await view.findByRole('link', { name: first.title! })).toBeVisible();
    const status = within(await directory()).getByRole('link', { name: /Featured/ });
    await expect(status.getAttribute('href')).toContain('subject=' + linkedModel.id);
    await userEvent.click(status);
    const result = await view.findByRole('link', { name: comparison.title! });
    await expect(result).toBeVisible();
    await expect(view.queryByRole('link', { name: interfaceRealmDiscussionThreads[1]!.title! })).toBeNull();
    const section = within(await directory()).getByRole('link', { name: /Comparing editions/ });
    const query = new URL(section.getAttribute('href')!, 'https://rezics.invalid').searchParams;
    await expect(query.get('subject')).toBe(linkedModel.id);
    await expect(query.get('filters')?.split(',')).toEqual([featured, comparingEditions]);
    await userEvent.click(section);
    await expect(await view.findByRole('link', { name: comparison.title! })).toBeVisible();
    const other = within(await directory()).getByRole('link', { name: /Book club/ });
    const move = new URL(other.getAttribute('href')!, 'https://rezics.invalid').searchParams;
    await expect(move.get('subject')).toBe(linkedModel.id);
    await expect(move.get('filters')?.split(',')).toHaveLength(2);
    await expect(move.get('filters')).toContain(featured);
    await expect(move.get('filters')).not.toContain(comparingEditions);
  },
};
export const MissingStarter: Story = { parameters: publicDirectory, render: render(combined, 'missing-starter', null) };
export const GuestClosed: Story = { parameters: { admitted: [] }, render: render(combined, 'current', null) };
export const PublicForMember: Story = {
  parameters: publicDirectory,
  render: render(combined, 'current', first.authorId),
};
export const Section: Story = { render: render({ filters: comparingEditions }) };
export const Combined: Story = {
  render: render({ filters: comparingEditions + ',' + featured, subjectId: linkedModel.id }),
};
export const NoAcceptedAnswer: Story = {
  render: render({ filters: featured, questionsOnly: 'yes', answerStatus: 'no-accepted-answer' }),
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
    await userEvent.click(await view.findByRole('button', { name: m.collection_filters() }));
    const body = within(context.canvasElement.ownerDocument.body);
    const panel = within(await body.findByRole('dialog', { name: m.collection_filters() }));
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
    const breadcrumb = (await view.findAllByRole('link', { name: /Readers Across Languages/ })).find((link) =>
      link.getAttribute('href')?.includes('source=managed'),
    );
    await expect(breadcrumb).toBeDefined();
    await userEvent.click(breadcrumb!);
    await expect(await view.findByRole('link', { name: comparison.title! })).toBeVisible();
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    const restored = view.getByRole('link', { name: comparison.title! });
    await expect(decodeURIComponent(restored.getAttribute('href')!)).toContain(
      'filters=' + comparingEditions + '%2C' + featured,
    );
  },
};
