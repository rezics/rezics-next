import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  emptyReadingInsightsYear,
  readingInsightsFixture,
  readingInsightsYear,
} from '../../../kernel/fake/library-reading-insights';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

type InsightsFixture = ReturnType<typeof readingInsightsFixture>;

const meta = {
  title: 'Library/Progress/Reading Insights Route',
  id: 'pages-library-reading-insights-route',
  parameters: { layout: 'fullscreen', admitted: ['reading_progress', 'personal_library'] },
  loaders: [() => ({ fixture: readingInsightsFixture() })],
  render: (_, { loaded }) => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/library/insights?year=${readingInsightsYear}`}
      prepareFixture={(loaded.fixture as InsightsFixture).prepare}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const OpenEmptyYear: Story = {
  name: 'Open a year with no reported completions',
  play: async ({ canvas, loaded, userEvent }) => {
    const fixture = loaded.fixture as InsightsFixture;
    await expect(await canvas.findByText('9007199254740993.250000')).toBeVisible();
    const originalYear = within(
      canvas.getByRole('region', { name: m.library_insights_reported_year({ year: readingInsightsYear }) }),
    );
    await expect(originalYear.getByRole('link', { name: m.library_insights_diary() })).toHaveAttribute(
      'href',
      expect.stringContaining(`year=${readingInsightsYear}`),
    );

    await expect(originalYear.getByRole('link', { name: m.library_yearly_goal_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/goals?year=${readingInsightsYear}`,
    );
    const breakdown = originalYear.getByText(m.rw_progress_month_details(), { selector: 'details > summary' });
    const details = breakdown.closest('details')!;
    const unallocatedMonth = within(details).getByText(m.library_insights_unallocated(), { selector: 'dt' });
    originalYear.getByRole('link', { name: m.library_insights_unallocated() }).focus();
    await userEvent.tab();
    await expect(breakdown).toHaveFocus();
    await expect(details).not.toHaveAttribute('open');
    await expect(unallocatedMonth).not.toBeVisible();
    // user-event does not synthesize Enter's native click on a summary.
    await userEvent.click(breakdown);
    await expect(details).toHaveAttribute('open');
    await expect(unallocatedMonth).toBeVisible();
    await userEvent.click(breakdown);
    await expect(breakdown).toHaveFocus();
    await expect(details).not.toHaveAttribute('open');
    await expect(unallocatedMonth).not.toBeVisible();

    // Leave the breakdown open so the next year must reset it.
    await userEvent.click(breakdown);
    await expect(details).toHaveAttribute('open');
    const table = originalYear.getByRole('table');
    await expect(table.scrollWidth).toBeLessThanOrEqual(table.parentElement!.clientWidth + 1);
    const year = canvas.getByRole('textbox', { name: m.library_insights_year() });
    await userEvent.clear(year);
    await userEvent.type(year, String(emptyReadingInsightsYear));
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.library_insights_open_year() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    const selectedYear = within(
      await canvas.findByRole('region', { name: m.library_insights_reported_year({ year: emptyReadingInsightsYear }) }),
    );
    const unallocated = selectedYear.getByRole('link', { name: m.library_insights_unallocated() });
    await expect(unallocated).toHaveAttribute(
      'href',
      expect.stringContaining(`year=${emptyReadingInsightsYear}&month=unallocated`),
    );
    const destination = new URL((unallocated as HTMLAnchorElement).href);
    await expect(destination.searchParams.get('returnTo')).toBe(
      `/${getLocale()}/library/insights?year=${emptyReadingInsightsYear}`,
    );
    await expect(
      selectedYear.getByText(m.rw_progress_month_details(), { selector: 'summary' }).closest('details'),
    ).not.toHaveAttribute('open');
    for (const count of within(unallocated.closest('tr')!).getAllByRole('cell')) {
      await expect(count).toHaveTextContent(/^0$/);
    }
    const allTime = within(canvas.getByRole('region', { name: m.library_insights_all_time() }));
    await expect(allTime.getByText('17', { exact: true })).toBeVisible();
    await expect(canvas.getByText('9007199254740993.250000')).toBeVisible();
    await expect(fixture.reads).toEqual([readingInsightsYear, emptyReadingInsightsYear]);
  },
};

export const RetryRead: Story = {
  name: 'Retry a failed private overview',
  loaders: [() => ({ fixture: readingInsightsFixture('retry') })],
  play: async ({ canvas, loaded, userEvent }) => {
    const fixture = loaded.fixture as InsightsFixture;
    await expect(await canvas.findByText(m.library_insights_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('region', { name: m.library_insights_all_time() })).toBeNull();
    await expect(fixture.reads).toEqual([readingInsightsYear]);

    await userEvent.click(canvas.getByRole('button', { name: m.library_insights_refresh() }));
    await expect(await canvas.findByText('9007199254740993.250000')).toBeVisible();
    await expect(canvas.queryByText(m.library_insights_unavailable())).toBeNull();
    await expect(fixture.reads).toEqual([readingInsightsYear, readingInsightsYear]);
  },
};

export const DeniedReader: Story = {
  name: 'Private overview refused',
  loaders: [() => ({ fixture: readingInsightsFixture('denied') })],
  play: async ({ canvas, loaded }) => {
    const fixture = loaded.fixture as InsightsFixture;
    await expect(await canvas.findByText(m.library_insights_denied())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.library_insights_diary() })).toBeNull();
    await expect(canvas.queryByRole('region', { name: m.library_insights_all_time() })).toBeNull();
    await expect(fixture.reads).toEqual([readingInsightsYear]);
  },
};
