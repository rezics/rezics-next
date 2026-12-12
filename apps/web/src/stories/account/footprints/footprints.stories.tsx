import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { footprintStoryBookId, prepareFootprints } from '../../../kernel/fake/footprints';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Account/Footprints',
  id: 'pages-account-footprints',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The installed private Footprints page with a synthetic Storybook account and constructed Kernel responses. The timeline separates user-recorded and Launcher process time. The recovery examples use the real read and revisioned edit actions.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const timelineFixture = prepareFootprints('timeline');
const emptyFixture = prepareFootprints('empty');
const readRecoveryFixture = prepareFootprints('read-retry');
const correctionRecoveryFixture = prepareFootprints('correction-retry');

export const Timeline: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={timelineFixture} />
  ),
  play: async ({ canvas }) => {
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getAllByRole('heading', { level: 3 })).toHaveLength(3);
    await expect(timeline.getAllByRole('link')[0]).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${footprintStoryBookId}`,
    );
    const row = within(timeline.getAllByRole('listitem')[1]!);
    const remove = row.getByRole('button', { name: m.footprint_delete() });
    await userEvent.click(remove);
    await expect(row.getByText(m.footprint_confirm())).toBeVisible();
    await userEvent.click(row.getByRole('button', { name: m.footprint_cancel() }));
    await expect(remove).toHaveFocus();
    await expect(timeline.getAllByRole('listitem')).toHaveLength(3);
  },
};

export const Empty: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={emptyFixture} />
  ),
};

export const RetryRead: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints"
      credentialMode="session"
      prepareFixture={readRecoveryFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.footprint_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.footprint_retry() }));
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getByText(m.footprint_unknown_duration())).toBeVisible();
    const totals = within(canvas.getByRole('region', { name: m.footprint_all_time() }));
    await expect(totals.getByText(m.footprint_reported())).toBeVisible();
    await expect(totals.getByText(m.footprint_process())).toBeVisible();
  },
};

export const RetryCorrection: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/my/footprints?targetId=${footprintStoryBookId}`}
      credentialMode="session"
      prepareFixture={correctionRecoveryFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await userEvent.click(timeline.getByRole('button', { name: m.footprint_edit() }));
    await waitFor(() => expect(canvas.getByRole('heading', { level: 2, name: m.footprint_edit() })).toHaveFocus());
    const seconds = canvas.getByRole('spinbutton', { name: m.footprint_seconds() });
    await expect(seconds).toHaveValue(1800);
    await userEvent.clear(seconds);
    await userEvent.type(seconds, '2700');
    await userEvent.click(canvas.getByRole('button', { name: m.footprint_save() }));

    const failure = within(await canvas.findByRole('alert'));
    await expect(failure.getByText(m.footprint_failed_retryable())).toBeVisible();
    await expect(seconds).toHaveValue(2700);
    await userEvent.click(failure.getByRole('button', { name: m.footprint_retry() }));
    const newDuration = m.footprint_duration({ hours: '0', minutes: '45', seconds: '0' });
    await waitFor(() => {
      const updatedTimeline = within(canvas.getByRole('region', { name: m.footprint_timeline() }));
      expect(updatedTimeline.getByText(newDuration, { exact: false })).toBeVisible();
      const totals = within(canvas.getByRole('region', { name: m.footprint_all_time() }));
      expect(totals.getByText(newDuration)).toBeVisible();
    });
    await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
  },
};

export const FilteredPhone: Story = {
  globals: { viewport: { value: 'phone390' } },
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints?fromDay=2026-11-25&beforeDay=2026-11-27"
      credentialMode="session"
      prepareFixture={timelineFixture}
    />
  ),
  play: async ({ canvas }) => {
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getByText(m.footprint_empty())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rw_personal_clear() }));
    await expect(await canvas.findByRole('heading', { name: m.footprint_undated() })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.rw_personal_clear() })).toBeNull();
  },
};
