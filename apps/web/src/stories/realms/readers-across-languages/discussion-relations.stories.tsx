import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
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
  name: 'Retry after losing the first link response',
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
