import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { MalRowReview, draftFromRow } from '../../../library/personal-mal-import/row';
import { MalConfirmPage } from '../../../library/personal-mal-import/confirm';
import { MalResultPage } from '../../../library/personal-mal-import/results';
import { labelReviewRow as row } from '../../../library/personal-mal-import/labels.fixture';
import type { MalPreviewRow } from '../../../library/personal-mal-import/contract';
import { m } from '../../../paraglide/messages.js';
import { cataloguePreviews } from './catalogue';

const meta = {
  title: 'Library/Imports/MAL Label Adoption',
  component: MalRowReview,
  args: { row, busy: false, onSave: () => {} },
  parameters: {
    layout: 'padded',
    viewport: {
      options: {
        phone: { name: '390', styles: { width: '390px', height: '844px' } },
        desktop: { name: '1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta<typeof MalRowReview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Review: Story = {
  args: { draft: draftFromRow(row), question: null, onChange: () => {}, onReadCurrent: () => {} },
};
const chosen = { id: '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa', revision: 3, name: 'Winter reading' };

function confirmation(previousRevision: number, rows: MalPreviewRow[] = [row]) {
  const draft = draftFromRow(row, { ...draftFromRow(row), pickedLabels: [{ ...chosen, revision: previousRevision }] });
  return (
    <MalConfirmPage
      rows={rows}
      drafts={{ [row.index]: draft }}
      question={null}
      voteReadbacks={new Map()}
      busy={false}
      confirmPrivacy={false}
      confirmTimestamps={false}
      onBack={() => {}}
      onConfirm={() => {}}
      onConfirmSource={() => {}}
    />
  );
}
export const Confirmation: StoryObj = {
  render: () => confirmation(chosen.revision),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText(chosen.name)[0]).toBeVisible();
    await expect(canvas.queryByText(shortenIdentifier(chosen.id))).toBeNull();
  },
};
export const ChangedLabel: StoryObj = {
  render: () => confirmation(chosen.revision - 1),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(chosen.name)).toBeNull();
    await expect(canvas.getAllByText(shortenIdentifier(chosen.id))[0]).toBeVisible();
    await expect(canvas.getByText(m.library_mal_label_repeated())).toBeVisible();
    const missing = canvas.getAllByText(m.library_rich_source_not_supplied());
    await expect(missing).toHaveLength(3);
    for (const field of missing) await expect(field).toBeVisible();
    await expect(canvas.getByText('duplicate-source-value')).not.toBeVisible();
  },
};

export const SourceMetadata: StoryObj = {
  beforeEach: () =>
    cataloguePreviews({
      [row.target!]: {
        id: row.target!,
        type: 'rezics:AnimeRelease',
        labels: { en: 'Cloud Harbor Postcards', 'zh-Hans': '云港明信片' },
        description: 'An apprentice courier delivers the final postcard of summer.',
        color: '#497887',
      },
    }),
  render: () => {
    const { labels: _labels, ...statusReview } = row.review!;
    const otherTarget = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';
    return confirmation(chosen.revision, [
      { ...row, fields: { my_privacy: '1', my_last_updated: '2025-06-09T11:27:00+09:00' } },
      {
        ...row,
        index: 1,
        title: 'The Rain Observatory',
        identifier: { ...row.identifier, value: '2' },
        fields: { my_privacy: 'circle', my_last_updated: '2025-02-30' },
        target: otherTarget,
        review: { ...statusReview, target: otherTarget, version: 'review-version-3' },
      },
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const warning = canvas.getByText(m.library_mal_source_timestamp_blocked());
    await expect(warning).toBeVisible();
    await expect(canvas.queryByText(m.library_mal_source_blocked())).toBeNull();
    const affected = within(warning.closest('li')!);
    await expect(affected.getByRole('heading', { name: 'The Rain Observatory' })).toBeVisible();
    await expect(affected.getByText(m.library_import_source_timestamp_precision())).toBeVisible();
    await expect(affected.getByText(m.library_mal_state_effect({ effect: m.library_state_planned() }))).toBeVisible();
    await expect(canvas.getByText('2025-06-09T11:27:00+09:00')).toBeVisible();
  },
};
export const PartialResults: StoryObj = {
  render: () => (
    <MalResultPage
      result={{
        id: 'retained',
        stopped: true,
        remaining: [0],
        outcomes: [
          {
            row: 0,
            status: 'applied',
            applied: ['tags'],
            retained: [],
            reason: null,
            labels: [
              {
                value: 0,
                status: 'accepted',
                labelId: 'native-label',
                assignment: { id: 'native-assignment', revision: 1 },
                reason: null,
              },
            ],
            remainingLabels: [1, 2],
          },
        ],
      }}
      rows={[row]}
      questionId={null}
      voteReadbacks={new Map()}
      titles={new Map([[0, row.title]])}
      admissions={new Map()}
      busy={false}
      canRetry={false}
      canRetrySource={false}
      onRetry={() => {}}
      onRetrySource={() => {}}
      onReview={() => {}}
      onReadVote={() => {}}
    />
  ),
};
