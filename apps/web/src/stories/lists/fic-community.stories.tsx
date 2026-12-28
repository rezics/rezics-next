import { ficDocument } from '@rezics/operations/fic-post';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback } from 'react';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { ficSocial, prepareFicCommunity, savedSuggestion } from '../../kernel/fake/a-fic-community';
import { prepareFicLists } from '../../kernel/fake/a-fic-private-list';
import { prepareFicShelf } from '../../kernel/fake/fic';
import { ficHref } from '../../library/fic/community/href';
import { getLocale } from '../../paraglide/runtime.js';
import { threadLocation } from '../../threads/thread-href';
import { workbenchCaseHref } from '../../moderation/workbench-case/read-model';
import { prepareReportReads } from '../moderation/reports/fixtures';
import { PageStory } from '../page';

type Scenario =
  | 'request'
  | 'wait'
  | 'ready'
  | 'first'
  | 'receipt'
  | 'audience'
  | 'revoked'
  | 'empty'
  | 'changed'
  | 'withdrawn'
  | 'author'
  | 'discussion'
  | 'group'
  | 'sparse'
  | 'review';

const reportId = '0192f3a0-6c1e-7b2a-9d4e-000000000533';
const prepareInspection = prepareReportReads((url) => {
  if (url.pathname !== '/v1/reports/' + reportId || url.searchParams.has('view')) return;
  const { reader, suggestion, revisionId, realmId, threadId } = ficSocial;
  const value = { id: suggestion, revisionId, availability: 'available', body: ficDocument(reader) };
  return {
    report: {
      id: reportId,
      target: { kind: 'post', id: suggestion },
      revisionId,
      reason: 'other',
      evidence: 'The later message might need a higher chapter number. Please check it before anyone opens it.',
      createdAt: '2026-11-28T10:28:00.000Z',
      outcome: null,
      resolvedAt: null,
    },
    inspection: {
      reportedRevision: { state: 'available', value, destination: null },
      currentTarget: { state: 'available', value, destination: { placeId: realmId, threadId } },
      viewer: { canDismiss: true, canTakeDown: true, canRestrictRevision: true },
    },
  };
});

function Community({ scenario }: { scenario: Scenario }) {
  const prepare = useCallback(() => {
    const release = scenario === 'review' ? prepareInspection() : prepareStoryServerRequests();
    const close = prepareFicCommunity(
      scenario === 'changed' || scenario === 'withdrawn' || scenario === 'sparse' ? scenario : undefined,
    );
    const closeLists = prepareFicLists(
      scenario === 'receipt' || scenario === 'audience' || scenario === 'empty' || scenario === 'revoked'
        ? scenario
        : 'ready',
    );
    const finish = prepareFicShelf(
      scenario === 'wait' || scenario === 'ready' ? [savedSuggestion(scenario === 'wait' ? 7 : 8)] : [],
    );
    return () => {
      finish();
      closeLists();
      close();
      release();
    };
  }, [scenario]);
  const locale = getLocale();
  const path =
    scenario === 'review'
      ? workbenchCaseHref(reportId, {
          boardId: ficSocial.realmId,
          status: 'pending',
          targetKind: 'post',
          order: 'oldest',
        })
      : scenario === 'group' || scenario === 'sparse'
        ? ficHref(locale, undefined, ficSocial.realmId)
        : scenario === 'discussion'
          ? threadLocation(locale, { id: ficSocial.threadId }, undefined, ficSocial.suggestion)
          : ficHref(locale, scenario === 'request' ? ficSocial.request : ficSocial.suggestion);
  return (
    <PageStory
      path={path}
      visitor="Signed In"
      credentialMode="session"
      accountId={scenario === 'author' || scenario === 'request' ? ficSocial.friend : ficSocial.reader}
      prepareFixture={prepare}
    />
  );
}

const meta = {
  title: 'Pages/Lists/Fic/Protected discussion',
  component: Community,
  parameters: { layout: 'fullscreen', reportPreview: true },
} satisfies Meta<typeof Community>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FirstVisit: Story = { args: { scenario: 'first' } };
export const ListReceiptInterrupted: Story = { args: { scenario: 'receipt' } };
export const ListPublishedDuringSave: Story = { args: { scenario: 'audience' } };
export const LostGroupDuringListReview: Story = { args: { scenario: 'revoked' } };
export const NoPrivateLists: Story = { args: { scenario: 'empty' } };
export const WaitingForChapterEight: Story = { args: { scenario: 'wait' } };
export const ReadyToRead: Story = { args: { scenario: 'ready' } };
export const AskTheGroup: Story = { args: { scenario: 'group' } };
export const EarlierRequests: Story = { args: { scenario: 'sparse' } };
export const RecommendToAReader: Story = { args: { scenario: 'request' } };
export const CorrectionAndWithdrawal: Story = { args: { scenario: 'author' } };
export const InTheThread: Story = { args: { scenario: 'discussion' } };
export const EditedDuringReveal: Story = { args: { scenario: 'changed' } };
export const LostAccess: Story = { args: { scenario: 'withdrawn' } };
export const InspectReport: Story = { args: { scenario: 'review' } };
