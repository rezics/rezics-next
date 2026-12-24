import type { Meta, StoryObj } from '@storybook/react-vite';
import { m } from '../../../paraglide/messages.js';
import { expect } from 'storybook/test';
import {
  ProgressionEarnedSummary,
  type ProgressionEarnedSummaryData,
} from '../../../features/engagement/progression-earned-summary';

const meta = {
  title: 'Account/Contribution Progress/Earned Summary',
  id: 'account-contribution-progress',
  component: ProgressionEarnedSummary,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Illustrative account read states for the private contribution summary.' } },
  },
  decorators: [
    (Story) => (
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof ProgressionEarnedSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

const opening: Extract<ProgressionEarnedSummaryData, { admission: 'admitted' }> = {
  admission: 'admitted',
  progress: { level: 2, totalXp: 100, levelStartXp: 100, nextLevelXp: null },
  explanation: {
    kind: 'approved_opening_post',
    deltaXp: 100,
  },
  achievement: { name: 'First contribution', status: 'complete' },
};

export const BeforeThreshold: Story = {
  args: {
    data: {
      admission: 'admitted',
      progress: { level: 1, totalXp: 0, levelStartXp: 0, nextLevelXp: 100 },
      explanation: null,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      m.checkin_xp_to_level({ remaining: 100, level: 2 }),
    );
    await expect(canvas.queryByRole('region', { name: m.contribution_track_rewards() })).toBeNull();
  },
};

export const Interrupted: Story = {
  args: { data: { ...opening, testCredit: { status: 'pending' } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(m.contribution_track_unlocked())).toBeVisible();
    await expect(canvas.getByText(m.contribution_track_waiting())).toBeVisible();
  },
};

export const Completed: Story = {
  args: {
    data: {
      ...opening,
      testCredit: { status: 'complete', issued: '7.50', available: '4.25' },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(m.contribution_track_unlocked())).toBeVisible();
    await expect(canvas.getByText(m.contribution_track_issued())).toBeVisible();
    await expect(canvas.getByText('4.25')).toBeVisible();
  },
};

export const Maximum: Story = {
  args: { data: opening },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(m.contribution_track_max())).toBeVisible();
    await expect(canvas.queryByRole('progressbar')).toBeNull();
  },
};

export const Corrected: Story = {
  args: {
    data: {
      ...opening,
      progress: { level: 1, totalXp: 0, levelStartXp: 0, nextLevelXp: 100 },
      explanation: { kind: 'source_correction', deltaXp: -100 },
      testCredit: { status: 'refused' },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(m.contribution_track_correction())).toBeVisible();
    await expect(canvas.getByText('-100 XP')).toBeVisible();
    await expect(canvas.getByText(m.contribution_track_refused())).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const Unadmitted: Story = {
  args: { data: { admission: 'closed' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('main')).toBeEmptyDOMElement();
  },
};
