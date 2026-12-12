import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ProofNavigation } from '../../../features/achievement-live/notice-proof';
import type { AchievementNoticeProof } from '../../../features/achievements/contracts';
import { AchievementNoticeProofPage } from '../../../features/achievements/notice-proof';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const reference = '019a0000-0000-7000-8000-000000000303';
const proof: AchievementNoticeProof = {
  key: 'catalogue-contributor',
  version: 2,
  title: 'Helping readers find the right edition',
  description: 'Contribute to edition discussions and correct catalogue records for other readers.',
  earnedAt: '2026-11-30T00:08:52.005Z',
  evidence: [
    { source: 'approved-post', reference, occurredAt: '2026-11-29T23:54:38.320Z' },
    { source: 'approved-post', reference, occurredAt: '2026-11-30T00:06:14.129Z' },
    { source: 'adopted-catalogue-correction', reference, occurredAt: '2026-11-30T00:06:14.130Z' },
    {
      source: 'adopted-catalogue-correction',
      reference: '019a0000-0000-7000-8000-000000000304',
      occurredAt: '2026-11-30T00:08:52.005Z',
    },
  ],
};

const meta = {
  title: 'Account/Achievements/Notice proof',
  component: AchievementNoticeProofPage,
  parameters: { layout: 'fullscreen' },
  args: { navigation: <ProofNavigation /> },
  decorators: [
    (Story) => (
      <PatternStory
        visitor="Signed In"
        path={`/achievements?key=${proof.key}&version=${proof.version}&proofId=${'a'.repeat(64)}`}
      >
        <main className="px-4 py-6 sm:px-6">
          <Story />
        </main>
      </PatternStory>
    ),
  ],
} satisfies Meta<typeof AchievementNoticeProofPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AcrossMidnight: Story = {
  args: { result: { state: 'ready', proof } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const evidence = within(await canvas.findByRole('region', { name: m.rwproofreturn_evidence() }));
    await expect(canvas.getByText(proof.description)).toBeVisible();
    await expect(canvas.getByText(m.rwproofreturn_version({ version: String(proof.version) }))).toBeVisible();
    await expect(evidence.getAllByRole('list', { name: /UTC/ })).toHaveLength(2);
    await expect(evidence.getAllByText(reference)).toHaveLength(3);
    await expect(evidence.getByText('00:06:14.129')).toBeVisible();
    await expect(evidence.getByText('00:06:14.130')).toBeVisible();
    await expect(evidence.queryByRole('link')).toBeNull();
    const back = canvas.getByRole('link', { name: m.inbox_notice_back() });
    await expect(back).toHaveAttribute('href', /\/inbox\?selection=all$/);
    back.focus();
    await userEvent.tab();
    const all = canvas.getByRole('link', { name: m.rwproofreturn_all() });
    await expect(all).toHaveFocus();
    await expect(all).toHaveAttribute('href', /\/achievements$/);
  },
};

export const Loading: Story = {
  args: { result: { state: 'loading' } },
};

export const Unavailable: Story = {
  args: { result: { state: 'unavailable' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.rwproofreturn_unavailable());
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.getByRole('link', { name: m.inbox_notice_back() })).toBeVisible();
    await expect(canvas.queryByText(reference)).toBeNull();
  },
};

export const RetryAvailable: Story = {
  args: { result: { state: 'unavailable' }, retry: fn() },
  play: async ({ canvasElement, args }) => {
    const retry = await within(canvasElement).findByRole('button', { name: m.sources_retry() });
    await expect(args.retry).not.toHaveBeenCalled();
    await userEvent.click(retry);
    await expect(args.retry).toHaveBeenCalledTimes(1);
  },
};
