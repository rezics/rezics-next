import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import { useMemo } from 'react';
import { SourceUpdateReports, type SourceUpdateReportsPort } from '../../../features/catalogue/source-update-reports';
import type { SourceUpdateReport } from '../../../features/catalogue/source-updates-contract';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

type Scenario = 'recent' | 'contributor' | 'unavailable' | 'recover';

const path = '/subjects/01953466-6c85-7923-8b52-000000000006/harbour-catalogue/sources';
const report: SourceUpdateReport = {
  id: '01953466-6c85-7923-8b52-000000000007',
  evidenceUrl:
    'https://archive.example.test/collections/harbour-catalogue/working-record/first-translated-edition/issued-description/record%2F2026?show=correction-history&language=en#revision-4',
  sourceModifiedOn: '2026-11-28',
  recordedAt: '2026-12-01T04:10:00.000Z',
};

function UpstreamUpdatesStory({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const port = useMemo<SourceUpdateReportsPort>(() => {
    if (scenario === 'contributor' || scenario === 'recover') {
      let firstRead = scenario === 'recover';
      let originalKey: string | undefined;
      let reports: SourceUpdateReport[] = [];
      const read: SourceUpdateReportsPort['read'] = async () => {
        if (firstRead) {
          await Promise.resolve();
          firstRead = false;
          return { kind: 'unavailable' };
        }
        return { kind: 'ready', reports, reportAvailability: 'allowed' };
      };
      return {
        read,
        write: async (input, key) => {
          const prior = reports[0];
          if (scenario === 'recover' && prior && originalKey) {
            if (
              originalKey !== key ||
              prior.evidenceUrl !== input.evidenceUrl ||
              prior.sourceModifiedOn !== input.sourceModifiedOn
            )
              return { kind: 'conflict' };
            originalKey = undefined;
            return {
              kind: 'recorded',
              receipt: { id: prior.id, recordedAt: prior.recordedAt },
              reading: { kind: 'unavailable' },
            };
          }
          const receipt = { id: crypto.randomUUID(), recordedAt: report.recordedAt };
          reports = [{ ...input, ...receipt }, ...reports].slice(0, 20);
          if (scenario === 'recover') {
            originalKey = key;
            return { kind: 'unavailable' };
          }
          return { kind: 'recorded', receipt, reading: await read() };
        },
      };
    }
    return {
      async read() {
        return scenario === 'recent'
          ? { kind: 'ready', reports: [report], reportAvailability: 'denied' }
          : { kind: 'unavailable' };
      },
    };
  }, [locale, scenario]);
  return (
    <PatternStory path={path} visitor={port.write ? 'Signed In' : 'Signed Out'}>
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
        <SourceUpdateReports key={`${scenario}:${locale}`} locale={locale} {...port} />
      </div>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Sources/Upstream Updates',
  id: 'patterns-subjects-upstream-updates',
  component: UpstreamUpdatesStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Illustrative catalogue report data and commands for the upstream updates section.',
      },
    },
  },
} satisfies Meta<typeof UpstreamUpdatesStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RecentReports: Story = {
  args: { scenario: 'recent' },
};

export const ContributorFormOpen: Story = {
  args: { scenario: 'contributor' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    await userEvent.click(await canvas.findByText(m.sources_updates_report({}, options)));
    await expect(canvas.getByLabelText(m.sources_updates_url({}, options))).toBeVisible();
  },
};

export const UnavailableRead: Story = {
  args: { scenario: 'unavailable' },
};

export const RecoverSubmission: Story = {
  args: { scenario: 'recover' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const readAgain = await canvas.findByRole('button', { name: m.sources_retry() });
    readAgain.focus();
    await userEvent.keyboard('{Enter}');
    const summary = await canvas.findByText(m.sources_updates_report());
    expect(summary).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const url = canvas.getByLabelText(m.sources_updates_url());
    const date = canvas.getByLabelText(m.sources_updates_date());
    const send = canvas.getByRole('button', { name: m.sources_updates_send() });
    await userEvent.type(url, 'ftp://archive.example.test/record');
    await userEvent.click(send);
    expect(url).toHaveFocus();
    expect(url).toHaveAccessibleDescription(m.rwsourceform_url());
    await userEvent.clear(url);
    await userEvent.type(url, report.evidenceUrl);
    await userEvent.click(send);
    expect(date).toHaveFocus();
    expect(date).toHaveAccessibleDescription(m.rwsourceform_date());
    fireEvent.change(date, { target: { value: report.sourceModifiedOn } });
    await userEvent.click(summary);
    await userEvent.click(summary);
    expect(url).toHaveValue(report.evidenceUrl);
    expect(date).toHaveValue(report.sourceModifiedOn);
    send.focus();
    await userEvent.keyboard('{Enter}');
    const retry = await canvas.findByRole('button', { name: m.sources_updates_retry() });
    expect(retry).toHaveFocus();
    expect(url).toHaveAttribute('readonly');
    expect(date).toHaveAttribute('readonly');
    expect(canvas.queryByText(m.sources_updates_saved())).toBeNull();
    await userEvent.keyboard('{Enter}');
    expect(await canvas.findByText(m.sources_updates_saved())).toBeVisible();
    expect(canvas.getByText(m.rwsourceform_scope())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.rwsourceform_view() })).toBeNull();
    expect(canvas.getByRole('button', { name: m.sources_retry() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const view = await canvas.findByRole('button', { name: m.rwsourceform_view() });
    await waitFor(() => expect(view).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const proof = canvas.getByRole('link', { name: report.evidenceUrl });
    expect(proof).toHaveFocus();
    expect(proof).toHaveAttribute('href', report.evidenceUrl);
    await userEvent.tab();
    expect(canvas.getByRole('button', { name: m.rwsourceform_back() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByLabelText(m.sources_updates_url())).toHaveFocus();
    expect(canvas.getByLabelText(m.sources_updates_url())).toHaveValue('');
  },
};
