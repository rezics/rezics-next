import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ProofNavigation } from '../../../features/achievement-live/notice-proof';
import { proof, reference } from '../../../kernel/fake/account-activity';
import { AchievementNoticeProofPage } from '../../../features/achievements/notice-proof';
import { localizeHref } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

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
    const [post, correction] = evidence.getAllByText(reference);
    await expect(post).not.toBeVisible();
    const toggle = post!.closest('details')!.querySelector('summary')!;
    toggle.focus();
    await userEvent.click(toggle);
    await expect(post).toBeVisible();
    await expect(correction).not.toBeVisible();
    await expect(evidence.getByText('00:06:14.129')).toBeVisible();
    await userEvent.click(correction!.closest('details')!.querySelector('summary')!);
    await expect(evidence.getByText('00:06:14.130')).toBeVisible();
    toggle.focus();
    await userEvent.click(toggle);
    await expect(post).not.toBeVisible();
    await expect(toggle).toHaveFocus();
    await expect(evidence.queryByRole('link')).toBeNull();
    const back = canvas.getByRole('link', { name: m.inbox_notice_back() });
    await expect(back.getAttribute('href')).toBe(localizeHref('/inbox?selection=all'));
    back.focus();
    await userEvent.tab();
    const all = canvas.getByRole('link', { name: m.rwproofreturn_all() });
    await expect(all).toHaveFocus();
    await expect(all.getAttribute('href')).toBe(localizeHref('/achievements'));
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
