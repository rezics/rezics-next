import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { managedHref } from '../../../community/realm-community/managed-address';
import {
  latestReport,
  openReport,
  originalReport,
  prepareReleaseReports,
  previewReport,
  reportRelease,
} from '../../../kernel/fake/discussion-relations';
import { interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';
import { threadHref } from '../../../threads/thread-href';
import { PageStory, pageReady } from '../../page';

const queue = managedHref('/realms/' + interfaceRealmId, { subjectId: reportRelease.id, filters: openReport });

function enter(path: string, scenario: Parameters<typeof prepareReleaseReports>[0]) {
  const guest = scenario === 'guest';
  function prepareFixture() {
    const requests = prepareStoryServerRequests();
    const release = prepareReleaseReports(scenario);
    return () => {
      release();
      requests();
    };
  }
  return () => (
    <PageStory
      visitor={guest ? 'Signed Out' : 'Signed In'}
      credentialMode={guest ? 'anonymous' : 'session'}
      accountId={guest ? undefined : scenario === 'questions' ? originalReport.thread.authorId : realmSettingsOwnerId}
      path={path}
      prepareFixture={prepareFixture}
      prepareSessionOnEntry
    />
  );
}

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Linked discussions',
  id: 'realms-discussion-relations',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'realm.discussion_subjects',
      'realm.discussion_classifications',
      'realm.discussion_classifications_set',
      'realm.discussion_links',
      'realm.discussion_links_set',
    ],
    docs: { description: { component: 'Fictional reports about the February release of a translation model.' } },
  },
  render: enter(queue, 'manager'),
  play: pageReady,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Manager: Story = {
  name: 'Open reports for one release',
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    for (const { thread } of [latestReport, originalReport])
      await expect(await view.findByRole('link', { name: thread.title }, { timeout: 8000 })).toBeVisible();
  },
};

export const Guest: Story = {
  name: 'Reader opening a locked duplicate',
  parameters: { admitted: ['realm_discussion_directory'] },
  render: enter(threadHref(latestReport.thread), 'guest'),
};

export const Related: Story = {
  name: 'Original report with an accepted workaround and related discussions',
  render: enter(threadHref(originalReport.thread), 'related'),
};

export const LostSave: Story = {
  name: 'Find the exact link after losing the response',
  render: enter(threadHref(latestReport.thread), 'lost'),
};

export const UnconfirmedLink: Story = {
  name: 'No current link after an uncertain response',
  render: enter(threadHref(latestReport.thread), 'unconfirmed-link'),
};

export const CompetingLink: Story = {
  name: 'Another manager marks the same pair as a duplicate',
  render: enter(threadHref(latestReport.thread), 'competing-link'),
};

export const ConcurrentDecision: Story = {
  ...CompetingLink,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.tlink_add() }));
    const dialog = within(await within(context.canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(await dialog.findByRole('button', { name: /Last paragraph missing/ }));
    await userEvent.click(await dialog.findByRole('radio', { name: m.tlink_pair() }));
    await userEvent.click(dialog.getByRole('button', { name: m.tlink_add() }));
    const page = within(context.canvasElement.ownerDocument.body);
    await expect(await page.findByText(m.tlink_exists())).toBeVisible();
    await expect(page.getByRole('link', { name: /Last paragraph missing/ })).toBeVisible();
    await expect(page.queryByRole('button', { name: m.tlink_retry() })).toBeNull();
    await expect(page.queryByText(m.tlink_saved())).toBeNull();
  },
};

export const ObservedLink: Story = {
  ...ConcurrentDecision,
  render: enter(threadHref(latestReport.thread), 'lost'),
};

export const CompareReports: Story = {
  name: 'Compare identical titles on different pages',
  render: enter(threadHref(latestReport.thread), 'compare'),
};

export const RevisedReport: Story = {
  name: 'The second report changes during review',
  render: enter(threadHref(latestReport.thread), 'changed'),
};

export const WithdrawnReport: Story = {
  name: 'The second report becomes unavailable during review',
  render: enter(threadHref(latestReport.thread), 'withdrawn'),
};

export const PreviewReport: Story = {
  name: 'Full report about the translation preview',
  render: enter(threadHref(previewReport.thread), 'compare'),
};

export const QuestionDesk: Story = {
  name: 'Find questions about an open release and accept a workaround',
  parameters: { admitted: ['realm_discussion_directory'] },
  render: enter(queue, 'questions'),
};
