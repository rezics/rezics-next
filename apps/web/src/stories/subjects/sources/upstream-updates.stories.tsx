import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo } from 'react';
import { SourceUpdateReports, type SourceUpdateReportsPort } from '../../../features/catalogue/source-update-reports';
import type { SourceUpdateReport } from '../../../features/catalogue/source-updates-contract';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

type Scenario = 'recent' | 'contributor' | 'unavailable';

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
    if (scenario === 'contributor') {
      let reports: SourceUpdateReport[] = [];
      const read = async () => ({ kind: 'ready', reports, reportAvailability: 'allowed' }) as const;
      return {
        read,
        write: async (input) => {
          const receipt = { id: crypto.randomUUID(), recordedAt: report.recordedAt };
          reports = [{ ...input, ...receipt }, ...reports].slice(0, 20);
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
    <PatternStory path={path} visitor={scenario === 'contributor' ? 'Signed In' : 'Signed Out'}>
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
